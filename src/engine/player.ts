// Preview playback: master clock, media element sync and WebGL rendering.
import { findMedia, findTrack, projectDuration } from "edit-shared/model/ops";
import { isRetimed, rampPeak } from "edit-shared/model/retime";
import { clipEnd, frameRound, clipSpeed, toSource } from "edit-shared/model/time";
import type { Clip, MediaItem, Project } from "edit-shared/model/project";
import { useEditor } from "../store/editor";
import { Compositor, previewSize, sourceTime, sourcesAt, type OutputFormat, type RenderOptions } from "edit-shared/engine/compositor";
import { onLutChange } from "./luts";
import { syncMixer } from "./audioGraph";
import { SourcePool, sharedAudioContext } from "./sources";
import { AudioScheduler } from "./audioScheduler";
import { FrameSource } from "edit-shared/engine/frameSource";
import { canDecode, videoIndex, type VideoIndex } from "edit-shared/engine/videoIndex";

/** Frame sources not needed for this long are closed (they hold GPU frames). */
const FRAME_SOURCE_IDLE_MS = 3000;
/** Frames kept decoded behind the playhead while paused. */
const PAUSED_BEHIND = 12;

/** Max preview canvas edge; larger projects are previewed downscaled. */
const PREVIEW_MAX_EDGE = 1920;
/** Drift beyond which a playing video is re-seeked; smaller drift is eased out by its speed. */
const DRIFT_TOLERANCE = 0.3;
/** Drift at which a playing video speeds up or slows down a little to catch up… */
const DRIFT_NUDGE = 0.02;
/** …and at which it goes back to normal speed (hysteresis: speed changes are not free). */
const DRIFT_SETTLED = 0.005;
/** The next clip's video starts this early (unseen), so it is already running at the cut. */
const VIDEO_LEAD = 0.25;
/**
 * First guess of the decoder's start-up time (play() to first shown frame). The real value is
 * measured on this computer while playing, so clips starting at the first frame of their file
 * are started that much before the cut on fast and slow machines alike.
 */
const VIDEO_STARTUP_GUESS = 0.06;
/** Clips starting within this window are pre-seeked to their in-point. */
const PREROLL = 1.5;
const CACHE_KEY = "videoedit.decoderCacheSeconds";
/** Default: keep decoders 5 minutes, long enough that normal editing never reloads them. */
const DEFAULT_CACHE_SECONDS = 300;

/** Seconds an unused clip keeps its decoder; 0 = never release. */
export function decoderCacheSeconds(): number {
  try {
    const v = localStorage.getItem(CACHE_KEY);
    return v === null ? DEFAULT_CACHE_SECONDS : Math.max(0, Number(v) || 0);
  } catch {
    return DEFAULT_CACHE_SECONDS;
  }
}
/** Playback waits at most this long for the picture after a jump, then goes on without it. */
const HOLD_MAX_MS = 5000;
/** Fastest J/L shuttle speed. */
const MAX_SHUTTLE = 8;

class Player {
  private pool = new SourcePool(() => this.requestRender());
  /** Exact-frame decoders (WebCodecs) per clip, with when each was last needed. */
  private frameSources = new Map<string, { src: FrameSource; used: number }>();
  /** Per decode path: true = WebCodecs, false = <video> (also while still checking). */
  private decodable = new Map<string, boolean>();
  private indexes = new Map<string, VideoIndex>();
  /** Sample-accurate preview audio; while playing forward its clock is the master clock. */
  private audio = new AudioScheduler();
  private canvas: HTMLCanvasElement | null = null;
  private compositor: Compositor | null = null;
  private raf = 0;
  private renderQueued = false;
  private clockStart = 0;
  private timeStart = 0;
  /** Playhead value last written by the player, to tell it apart from user seeks. */
  private ownPlayhead = -1;
  /** Playback speed; negative plays backwards. */
  private rate = 1;
  /**
   * Timeline time forward playback waits at until its picture is decoded (at the start and after
   * a jump), or null. A file with a keyframe only every few seconds takes a moment to get there;
   * without waiting the clock runs on and the picture shows an old frame, then chases the sound.
   */
  private holdAt: number | null = null;
  private holdSince = 0;
  /** Output framing previewed on the Deliver page (null = timeline framing). */
  private output: OutputFormat | null = null;
  private gradeMode: "on" | "off" | "split" = "on";
  /** Receives small graded frames for the scopes (rows bottom-up). */
  private scopeListener: ((pixels: Uint8Array, width: number, height: number) => void) | null = null;
  private scopeFrame = 0;
  /** Recording a voiceover: playback goes on past the end of the project until it is stopped. */
  private openEnded = false;
  /** Told the timeline time being heard, every frame of forward playback. */
  private clockListener: ((t: number) => void) | null = null;
  private cacheMs = decoderCacheSeconds() > 0 ? decoderCacheSeconds() * 1000 : Infinity;

  constructor() {
    onLutChange(() => this.requestRender());
    useEditor.subscribe((s, prev) => {
      if (s.project !== prev.project) {
        const p = s.project;
        this.pool.prune(new Set(p.clips.map((c) => c.id)), new Set(p.media.map((m) => m.id)));
        // Index new videos now, so clips start on exact frames rather than switching over mid-play.
        for (const m of p.media) {
          if (m.kind === "video" && m.status === "ready" && !this.decodable.has(m.playbackPath ?? m.path)) this.checkDecodable(m.playbackPath ?? m.path);
        }
        const ids = new Set(p.clips.map((c) => c.id));
        for (const id of [...this.frameSources.keys()]) if (!ids.has(id)) this.closeFrameSource(id);
      }
      if (prev.playing && !s.playing) {
        // Playback ended, by pause() or by anything else that cleared the flag (a project being
        // loaded): nothing keeps running or sounding.
        this.cancelFrame();
        this.pool.pauseAll();
        this.audio.stop();
        this.rate = 1;
        this.holdAt = null;
        this.openEnded = false;
        this.clockListener = null;
      }
      if (s.playing && s.playhead !== this.ownPlayhead && s.playhead !== prev.playhead) {
        // A recording belongs to one stretch of the timeline: a jump ends it.
        if (this.openEnded) queueMicrotask(() => this.pause());
        // User seeked during playback: restart the clock from there.
        this.timeStart = s.playhead;
        this.clockStart = performance.now();
        this.pool.pauseAll();
        if (this.rate > 0) this.hold(s.playhead);
      }
      if (!s.playing && (s.playhead !== prev.playhead || s.project !== prev.project)) {
        this.sync(s.project, s.playhead, false, 1);
        this.audio.prefetch(s.project, s.playhead);
        this.requestRender();
      }
    });
  }

  /** Frames are paced by the window showing the canvas: an undocked viewer keeps going when the main window is covered. */
  private rafWin: Window = window;
  private view(): Window {
    return this.canvas?.ownerDocument.defaultView ?? window;
  }
  private nextFrame(cb: FrameRequestCallback) {
    this.rafWin = this.view();
    this.raf = this.rafWin.requestAnimationFrame(cb);
  }
  private cancelFrame() {
    try {
      this.rafWin.cancelAnimationFrame(this.raf);
    } catch {
      // Its window is gone already.
    }
  }

  attach(canvas: HTMLCanvasElement) {
    const moved = !!this.canvas && this.canvas.ownerDocument !== canvas.ownerDocument;
    this.canvas = canvas;
    // Docked or undocked mid-playback: carry on with the new window's frames.
    if (moved && useEditor.getState().playing) {
      this.cancelFrame();
      this.nextFrame(this.tick);
    }
    // A canvas keeps its WebGL context for life, so remounting the same canvas
    // (React StrictMode does this) must reuse the compositor, not recreate it.
    if (this.compositor?.canvas !== canvas) {
      this.compositor?.dispose();
      this.compositor = new Compositor(canvas);
    }
    // Compile transition shaders when idle rather than on the first transition.
    const c = this.compositor;
    setTimeout(() => this.compositor === c && c.precompile(), 500);
    const { project, playhead } = useEditor.getState();
    this.sync(project, playhead, false, 1);
    this.requestRender();
  }

  detach(canvas: HTMLCanvasElement) {
    if (this.canvas === canvas) this.canvas = null;
  }

  /** Previews the given output framing (Deliver page), or the timeline's own when null. */
  setOutput(output: OutputFormat | null) {
    this.output = output;
    this.requestRender();
  }

  /** How long unused clips keep their decoders (0 = forever). */
  setDecoderCacheSeconds(seconds: number) {
    try {
      localStorage.setItem(CACHE_KEY, String(seconds));
    } catch {
      // Applies to this session only.
    }
    this.cacheMs = seconds > 0 ? seconds * 1000 : Infinity;
  }

  /** Frees all decoders not in use right now (Settings → Clear preview cache). */
  clearCache() {
    this.pool.releaseAll();
    this.requestRender();
  }

  /** Preview audio diagnostics (self-test). */
  get audioStats() {
    return this.audio.stats;
  }

  /**
   * Preview video diagnostics while playing: frames drawn, video layers missing
   * (not decoded yet: drawn as nothing), and how far shown frames were from the clock.
   */
  readonly videoStats = { frames: 0, layers: 0, missing: 0, late: 0, maxDriftMs: 0, seeks: 0, sumOffMs: 0, measured: 0, hist: [0, 0, 0, 0, 0], startupMs: 0 };
  /** Measured decoder start-up time, seconds (running average). */
  private startup = VIDEO_STARTUP_GUESS;
  /** Last frame each playing video actually put on screen: its media time and when it was shown (performance.now()). */
  private shown = new WeakMap<HTMLVideoElement, { mediaTime: number; at: number }>();
  private watching = new WeakSet<HTMLVideoElement>();

  /** Starts a video and follows the frames it presents, which is where it really is. */
  private start(el: HTMLVideoElement, rate: number) {
    this.shown.delete(el);
    el.playbackRate = rate;
    const asked = performance.now();
    void el.play().catch(() => {});
    if (typeof el.requestVideoFrameCallback !== "function" || this.watching.has(el)) return;
    this.watching.add(el);
    let first = true;
    const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
      const at = meta.expectedDisplayTime ?? meta.presentationTime;
      this.shown.set(el, { mediaTime: meta.mediaTime, at });
      if (first) {
        first = false;
        // Start-up = asking to play → first frame on screen; averaged over many starts.
        const took = Math.min(0.3, Math.max(0, (at - asked) / 1000));
        this.startup = this.startup * 0.8 + took * 0.2;
        this.videoStats.startupMs = this.startup * 1000;
      }
      if (el.paused) this.watching.delete(el);
      else el.requestVideoFrameCallback(onFrame);
    };
    el.requestVideoFrameCallback(onFrame);
  }

  /** Media time of what a video shows right now: its last presented frame, carried forward; else currentTime. */
  private position(el: HTMLVideoElement): number {
    const f = this.shown.get(el);
    const now = performance.now();
    if (!f || el.paused || now - f.at > 150) return el.currentTime;
    const pos = f.mediaTime + ((now - f.at) / 1000) * el.playbackRate;
    // A frame from before a seek says nothing about where the element is now.
    return Math.abs(pos - el.currentTime) > 0.1 ? el.currentTime : pos;
  }

  /** State of every exact-frame decoder (self-test diagnostics). */
  debugFrames(): string {
    const lines = [...this.frameSources].map(([id, e]) => `${id.slice(0, 6)} failed=${e.src.failed} ${e.src.debug()}`);
    return `hold=${this.holdAt} decoders=${this.frameSources.size} videos=${this.pool.size} decodable=${[...this.decodable.values()].join(",")}\n  ${lines.join("\n  ")}`;
  }

  /** Live decoders, for the settings readout. */
  get cachedDecoders() {
    return this.pool.size;
  }

  /** Colour page: show grades, bypass them, or split before/after. */
  setGradeMode(mode: "on" | "off" | "split") {
    this.gradeMode = mode;
    this.requestRender();
  }

  setScopeListener(fn: ((pixels: Uint8Array, width: number, height: number) => void) | null) {
    this.scopeListener = fn;
    this.requestRender();
  }

  /** Starts playback, or changes speed while playing. */
  play(rate = 1) {
    const st = useEditor.getState();
    if (st.playing && rate === this.rate) return;
    // Another speed or direction ends a recording.
    if (st.playing && this.openEnded) return this.pause();
    const end = this.openEnded ? Infinity : projectDuration(st.project);
    if (end <= 0) return;
    void sharedAudioContext().resume();
    const wasPlaying = st.playing;
    if (!wasPlaying && rate > 0 && st.playhead >= end - 1e-3) st.setPlayhead(0);
    if (!wasPlaying && rate < 0 && st.playhead <= 1e-3) return;
    // Re-anchor the clock where the playhead is now.
    this.timeStart = useEditor.getState().playhead;
    this.clockStart = performance.now();
    this.ownPlayhead = this.timeStart;
    this.rate = rate;
    this.pool.pauseAll();
    this.holdAt = null;
    if (rate > 0) this.hold(this.timeStart);
    else this.audio.stop();
    st.setPlaying(true, rate);
    if (!wasPlaying) this.nextFrame(this.tick);
  }

  /** Plays from the playhead without stopping at the end of the project, for recording along. */
  record(onClock: (t: number) => void) {
    this.pause();
    this.openEnded = true;
    this.clockListener = onClock;
    this.play();
  }

  /** J/L: starts playing in a direction; repeated presses double the speed. */
  shuttle(dir: 1 | -1) {
    const playing = useEditor.getState().playing;
    const next = playing && Math.sign(this.rate) === dir ? Math.min(Math.abs(this.rate) * 2, MAX_SHUTTLE) * dir : dir;
    this.play(next);
  }

  pause() {
    const st = useEditor.getState();
    if (!st.playing) return;
    this.cancelFrame();
    this.pool.pauseAll();
    this.audio.stop();
    st.setPlaying(false, 1);
    this.rate = 1;
    st.setPlayhead(frameRound(st.playhead, st.project.settings.fps));
  }

  toggle() {
    if (useEditor.getState().playing) this.pause();
    else this.play();
  }

  /** Steps whole frames while paused. */
  step(frames: number) {
    const st = useEditor.getState();
    if (st.playing) this.pause();
    const fps = st.project.settings.fps;
    st.setPlayhead(frameRound(useEditor.getState().playhead + frames / fps, fps));
  }

  /** Forward playback starts from `t` once the picture there is ready (see tick). */
  private hold(t: number) {
    this.audio.stop();
    this.holdAt = t;
    this.holdSince = performance.now();
  }

  /** Whether every video layer at `t` has its frame decoded. */
  private pictureReady(p: Project, t: number): boolean {
    for (const n of sourcesAt(p, t)) {
      if (n.media.kind !== "video") continue;
      const e = this.frameSources.get(n.clip.id);
      if (e) {
        if (!e.src.has(n.time)) return false;
      } else if (this.pool.hasVideo(n.clip.id)) {
        const el = this.pool.video(n.clip, n.media);
        if (el.seeking || el.readyState < 2) return false;
      }
    }
    return true;
  }

  private tick = () => {
    const st = useEditor.getState();
    if (!st.playing) return;
    if (this.holdAt !== null) {
      const at = this.holdAt;
      // Decode exactly this frame, as when paused; sound and clock start with it.
      this.sync(st.project, at, false, 1);
      if (!this.pictureReady(st.project, at) && performance.now() - this.holdSince < HOLD_MAX_MS) {
        this.draw(st.project, at);
        this.nextFrame(this.tick);
        return;
      }
      this.holdAt = null;
      this.timeStart = at;
      this.clockStart = performance.now();
      this.audio.start(st.project, at, this.rate);
    }
    const end = this.openEnded ? Infinity : projectDuration(st.project);
    // Forward playback follows the audio clock, so picture and sound cannot drift apart.
    const t = this.rate > 0 ? this.audio.now() : this.timeStart + ((performance.now() - this.clockStart) / 1000) * this.rate;
    if (t >= end || (this.rate < 0 && t <= 0)) {
      const stop = t >= end ? end : 0;
      this.ownPlayhead = stop;
      st.setPlayhead(stop);
      this.pause();
      return;
    }
    this.clockListener?.(t);
    this.ownPlayhead = t;
    st.setPlayhead(t);
    this.sync(st.project, t, true, this.rate);
    this.draw(st.project, t);
    this.nextFrame(this.tick);
  };

  /** The clip's exact-frame decoder, or null when it plays through a <video> element. */
  private frameSource(clip: Clip, media: MediaItem): FrameSource | null {
    // An optimized copy (e.g. of ProRes) is H.264 and decodes where the original cannot.
    const path = media.playbackPath ?? media.path;
    const ok = this.decodable.get(path);
    if (ok === undefined) {
      this.checkDecodable(path);
      return null;
    }
    if (!ok) return null;
    let e = this.frameSources.get(clip.id);
    if (e?.src.failed) {
      // The decoder gave up on this file: back to <video> for good.
      this.decodable.set(path, false);
      this.closeFrameSource(clip.id);
      return null;
    }
    if (e && e.src.path !== path) {
      this.closeFrameSource(clip.id);
      e = undefined;
    }
    if (!e) {
      e = { src: new FrameSource(path, this.indexes.get(path)!, () => this.onFrameDecoded()), used: performance.now() };
      this.frameSources.set(clip.id, e);
    }
    return e.src;
  }

  /** Finds out (once per file) whether WebCodecs can decode it; until then it plays through <video>. */
  private checkDecodable(path: string) {
    this.decodable.set(path, false);
    void (async () => {
      const yes = await canDecode(path);
      const idx = yes ? await videoIndex(path) : null;
      if (idx) this.indexes.set(path, idx);
      this.decodable.set(path, !!idx);
      if (idx) {
        // Switch clips over right away, also while paused.
        const st = useEditor.getState();
        if (!st.playing) this.sync(st.project, st.playhead, false, 1);
        this.requestRender();
      }
    })();
  }

  /** A seek finished decoding: while paused, show it. */
  private onFrameDecoded() {
    if (!useEditor.getState().playing) this.requestRender();
  }

  private closeFrameSource(clipId: string) {
    const e = this.frameSources.get(clipId);
    if (!e) return;
    e.src.close();
    this.frameSources.delete(clipId);
    this.compositor?.forgetFrames(clipId);
  }

  /** Keeps a playing video on `target`: small drift is eased out by its speed; a seek (which stutters) only for large drift. */
  private drive(el: HTMLVideoElement, target: number, rate: number, drift: number) {
    const off = this.position(el) - target;
    if (el.paused) {
      // Prerolled elements are already close: starting without a seek avoids a blank frame.
      if (Math.abs(off) > 0.1) el.currentTime = target;
      this.start(el, rate);
      return;
    }
    if (Math.abs(off) > drift) {
      this.videoStats.seeks++;
      this.shown.delete(el);
      el.currentTime = target;
      return;
    }
    // Each speed change briefly stalls the decoder, so only three speeds, switched with hysteresis.
    const current = el.playbackRate / rate;
    let want = current;
    if (off < -DRIFT_NUDGE) want = 1.05;
    else if (off > DRIFT_NUDGE) want = 0.95;
    else if ((current > 1 && off > -DRIFT_SETTLED) || (current < 1 && off < DRIFT_SETTLED)) want = 1;
    if (Math.abs(current - want) > 1e-3) el.playbackRate = rate * want;
  }

  /** Brings every media element in line with time `t`. */
  private sync(p: Project, t: number, playing: boolean, rate: number) {
    // Elements cannot play backwards: reverse shuttle seeks frame by frame instead.
    const forward = playing && rate > 0;
    const drift = DRIFT_TOLERANCE * Math.max(1, rate);
    const fps = p.settings.fps;

    // Video: exactly the frames the compositor will draw (both sides of transitions).
    const needed = new Map(sourcesAt(p, t).map((n) => [n.clip.id, n]));
    for (const clip of p.clips) {
      const media = findMedia(p, clip.mediaId);
      const track = findTrack(p, clip.trackId);
      if (!media || media.kind !== "video" || track?.kind !== "video") continue;
      if (media.status === "error" || media.status === "importing") continue;
      const need = needed.get(clip.id);
      const upcoming = !need && clip.start > t && clip.start - t < PREROLL;
      // Footage plays `sp` times as fast as the timeline; source times below are in file seconds.
      const sp = clipSpeed(clip);
      const srcIn = toSource(clip, clip.in);
      const srcRate = rate * sp;
      if (!need && !upcoming && !this.pool.hasVideo(clip.id)) continue;
      if (need || upcoming) this.pool.touch(clip.id);
      const frames = need || upcoming || this.frameSources.has(clip.id) ? this.frameSource(clip, media) : null;
      if (frames) {
        // Exact frames: decode around the needed time; the next clip has its first frames ready before the cut.
        if (this.pool.hasVideo(clip.id)) this.pool.releaseVideo(clip.id);
        const entry = this.frameSources.get(clip.id)!;
        if (need) {
          if (playing && rate < 0) frames.wantReverse(need.time, -srcRate);
          // Paused: a few frames are kept behind the playhead, so stepping back is instant.
          // A ramp's fast stretch needs more decoded ahead than its average speed suggests.
          else frames.want(need.time, forward ? 0.5 * Math.max(1, srcRate * (clip.ramp ? rampPeak(clip.ramp) : 1)) : 0.05, forward ? 0 : PAUSED_BEHIND);
          entry.used = performance.now();
        } else if (upcoming) {
          frames.want(srcIn, 0.15);
          entry.used = performance.now();
        }
        continue;
      }
      const el = this.pool.video(clip, media);
      if (need) {
        // Held handle frames (past the media's end) must not play on.
        // Freeze frames and ramps can't be played by a media element at one rate: shown frame by frame.
        const holding = isRetimed(clip) || Math.abs(need.time - sourceTime(clip, t)) > 1e-3;
        if (forward && !holding) {
          this.drive(el, need.time, srcRate, drift * sp);
        } else {
          if (!el.paused) el.pause();
          if (Math.abs(el.currentTime - need.time) > 0.5 / fps) this.pool.seek(el, need.time);
        }
      } else {
        // With footage before the in-point, the clip runs in early (not drawn yet) and is up to speed at the cut.
        const runIn = srcIn >= VIDEO_LEAD * sp;
        if (forward && upcoming && runIn && clip.start - t <= VIDEO_LEAD) {
          this.drive(el, srcIn - (clip.start - t) * sp, srcRate, drift * sp);
          continue;
        }
        if (forward && upcoming && !runIn && clip.start - t <= this.startup / rate) {
          if (el.paused) this.start(el, srcRate);
          continue;
        }
        if (!el.paused) el.pause();
        const ready = runIn ? srcIn - VIDEO_LEAD * sp : srcIn;
        if (upcoming && Math.abs(el.currentTime - ready) > 0.05) this.pool.seek(el, ready);
      }
    }

    syncMixer(p);
    if (forward) this.audio.update(p, t);
    if (this.cacheMs !== Infinity) this.pool.releaseIdle(this.cacheMs);
    const now = performance.now();
    for (const [id, e] of this.frameSources) if (now - e.used > FRAME_SOURCE_IDLE_MS) this.closeFrameSource(id);
  }

  requestRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    this.view().requestAnimationFrame(() => {
      this.renderQueued = false;
      const st = useEditor.getState();
      if (!st.playing) this.draw(st.project, st.playhead);
    });
  }

  private draw(p: Project, t: number) {
    if (!this.compositor || !this.canvas) return;
    const { width, height } = previewSize(p, this.output, PREVIEW_MAX_EDGE);
    const playing = useEditor.getState().playing;
    if (playing) this.videoStats.frames++;
    const resolve: RenderOptions["resolve"] = (clip, media, time) => {
        const frames = media.kind === "video" ? this.frameSources.get(clip.id)?.src : undefined;
        if (frames && !frames.failed) {
          if (playing && this.rate < 0) return frames.reverseFrameAt(time) ?? frames.frameAt(time);
          const f = frames.frameAt(time);
          if (playing && f instanceof VideoFrame) {
            this.videoStats.layers++;
            if (!f) this.videoStats.missing++;
            else {
              const signed = (f.timestamp / 1e6 - time) * 1000;
              const drift = Math.abs(signed);
              if (drift > 1000 / p.settings.fps) this.videoStats.late++;
              this.videoStats.maxDriftMs = Math.max(this.videoStats.maxDriftMs, drift);
              this.videoStats.sumOffMs += signed;
              this.videoStats.measured++;
              this.videoStats.hist[drift < 8 ? 0 : drift < 17 ? 1 : drift < 33 ? 2 : drift < 50 ? 3 : 4]++;
            }
          }
          return f;
        }
        if (media.kind === "image") {
          const img = this.pool.image(media);
          return img.complete && img.naturalWidth ? img : null;
        }
        if (media.kind !== "video" || !this.pool.hasVideo(clip.id)) {
          if (playing && media.kind === "video") this.videoStats.missing++;
          return null;
        }
        const v = this.pool.video(clip, media);
        if (playing) {
          this.videoStats.layers++;
          if (v.readyState < 2) this.videoStats.missing++;
          else {
            const signed = (this.position(v) - sourceTime(clip, t)) * 1000;
            const drift = Math.abs(signed);
            this.videoStats.sumOffMs += signed;
            this.videoStats.measured++;
            this.videoStats.hist[drift < 8 ? 0 : drift < 17 ? 1 : drift < 33 ? 2 : drift < 50 ? 3 : 4]++;
            if (drift > 1000 / p.settings.fps) this.videoStats.late++;
            this.videoStats.maxDriftMs = Math.max(this.videoStats.maxDriftMs, drift);
          }
        }
        return v.readyState >= 2 ? v : null;
    };
    this.compositor.render(p, t, width, height, {
      showOffline: true,
      rotation: (clip) => this.frameSources.get(clip.id)?.src.idx.rotation ?? 0,
      stamp: (clip, bmp) => this.frameSources.get(clip.id)?.src.copyStamp(bmp) ?? 0,
      output: this.output ?? undefined,
      gradeMode: this.gradeMode,
      resolve,
    });
    // Scopes analyse a small graded frame; during playback every third frame is enough.
    if (this.scopeListener && (!useEditor.getState().playing || this.scopeFrame++ % 3 === 0)) {
      const sw = 320;
      const sh = Math.max(2, Math.round((sw * p.settings.height) / p.settings.width));
      this.scopeListener(this.compositor.capture(p, t, sw, sh, { resolve }), sw, sh);
    }
  }
}

export const player = new Player();

/** Time of the clip edge nearest to `t` in the given direction, for edit-point navigation. */
export function nextEditPoint(p: Project, t: number, dir: 1 | -1): number | null {
  const pts = p.clips.flatMap((c) => [c.start, clipEnd(c)]);
  const candidates = pts.filter((x) => (dir > 0 ? x > t + 1e-6 : x < t - 1e-6));
  if (!candidates.length) return dir < 0 ? 0 : null;
  return dir > 0 ? Math.min(...candidates) : Math.max(...candidates);
}
