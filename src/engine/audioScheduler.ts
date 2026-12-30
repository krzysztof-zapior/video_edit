// Preview audio, scheduled sample-accurately in Web Audio. FFmpeg decodes each
// file in short chunks; chunks are queued on the AudioContext clock a little
// ahead of the playhead, so consecutive clips join without gaps and stay in
// step with the picture (which follows this clock, see Player).
import { backend } from "../lib/backend";
import { resolveVolume } from "edit-shared/model/animation";
import { isAudible } from "../model/audio";
import { isRetimed } from "edit-shared/model/retime";
import { findMedia, findTrack } from "edit-shared/model/ops";
import { clipEnd, clipSpeed, toSource } from "edit-shared/model/time";
import { effectiveAudioClips } from "edit-shared/model/transitions";
import type { Clip, Project } from "edit-shared/model/project";
import { audioContext, trackInput } from "./audioGraph";
import { clipDenoise, duckGainAt } from "./levels";

const RATE = 48000;
/** Seconds of source audio per decoded chunk. */
const CHUNK = 5;
/** Decoded chunks kept in memory (each ~1.9 MB). */
const MAX_CHUNKS = 48;
/** Audio is queued this far ahead of the playhead (timeline seconds). */
const LOOKAHEAD = 1;
/** Chunks are requested this far ahead, so they are decoded before they are queued. */
const PREFETCH = 4;
/** Tiny fade at clip edges: a cut lands mid-waveform and would otherwise click. */
const EDGE = 0.004;
/**
 * Sped-up, slowed-down and pitch-shifted clips are decoded already stretched (as in the render).
 * Stretched chunks don't line up sample for sample, so neighbours overlap by this much
 * (seconds) and cross-fade; each is decoded a little longer (TAIL source seconds) for it.
 */
const XFADE = 0.015;
const TAIL = 0.1;
/**
 * WebKitGTK (Linux) reports no output latency, though its sound waits in a 60 ms buffer filled 40 ms
 * at a time: measured 98 ms by recording the program's own output. Without it the picture runs
 * ahead of the sound, and recorded voiceovers land late by as much.
 */
const WEBKITGTK_OUTPUT_LATENCY = 0.098;
const isWebKitGtk = typeof navigator !== "undefined" && /Linux/.test(navigator.userAgent ?? "") && !/Chrom|Firefox/.test(navigator.userAgent);

interface Voice {
  clip: Clip;
  /** Clip edge fades → per-frame level (fades, keyframes, track volume) → clip pan → track bus. */
  edge: GainNode;
  level: GainNode;
  pan: StereoPannerNode;
  sources: AudioBufferSourceNode[];
  /** Timeline time up to which this clip has been queued. */
  queuedTo: number;
  /** Whether its first piece is queued (that one fades in, even when playback starts mid-clip). */
  started: boolean;
}

const chunks = new Map<string, Promise<AudioBuffer | null>>();

/** How a clip's sound is stretched: speed (same pitch) and pitch shift (same length). */
interface Stretch {
  speed: number;
  pitch: number;
  formant: boolean;
}
const NO_STRETCH: Stretch = { speed: 1, pitch: 0, formant: false };
const stretchOf = (c: Clip): Stretch => ({ speed: clipSpeed(c), pitch: c.pitch ?? 0, formant: !!c.formant });
const isStretched = (s: Stretch) => s.speed !== 1 || s.pitch !== 0;

function chunk(path: string, index: number, filter?: string, st: Stretch = NO_STRETCH): Promise<AudioBuffer | null> {
  const key = `${path}|${index}|${filter ?? ""}|${st.speed}|${st.pitch}|${st.formant}`;
  let p = chunks.get(key);
  if (p) {
    // Most recently used last.
    chunks.delete(key);
    chunks.set(key, p);
    return p;
  }
  p = backend
    .audioChunk(
      path,
      index * CHUNK,
      isStretched(st) ? CHUNK + TAIL : CHUNK,
      filter,
      st.speed !== 1 ? st.speed : undefined,
      st.pitch || undefined,
      st.pitch ? st.formant : undefined,
    )
    .then((bytes) => {
      const data = new Float32Array(bytes);
      const frames = Math.floor(data.length / 2);
      if (!frames) return null;
      const buf = audioContext().createBuffer(2, frames, RATE);
      const l = buf.getChannelData(0);
      const r = buf.getChannelData(1);
      for (let i = 0; i < frames; i++) {
        l[i] = data[2 * i];
        r[i] = data[2 * i + 1];
      }
      return buf;
    })
    .catch(() => null);
  chunks.set(key, p);
  while (chunks.size > MAX_CHUNKS) chunks.delete(chunks.keys().next().value!);
  return p;
}

/** Resolved chunks, for queuing without waiting. */
const ready = new Map<Promise<AudioBuffer | null>, AudioBuffer | null>();
function readyChunk(path: string, index: number, filter?: string, st: Stretch = NO_STRETCH): AudioBuffer | null | undefined {
  const p = chunk(path, index, filter, st);
  if (ready.has(p)) return ready.get(p);
  void p.then((b) => {
    ready.set(p, b);
    // Forget results of chunks evicted from the cache.
    for (const k of ready.keys()) if (![...chunks.values()].includes(k)) ready.delete(k);
  });
  return undefined;
}

/** File time range (source seconds) a clip plays between timeline times `a` and `b`. */
function sourceRange(clip: Clip, a: number, b: number) {
  return { from: toSource(clip, clip.in + (a - clip.start)), to: toSource(clip, clip.in + (b - clip.start)) };
}

/**
 * The decoded chunk holding a clip's sound at timeline time `a`, and the timeline
 * time its piece runs to (the chunk's end or the clip's `end`), always after `a`.
 */
export function pieceAt(clip: Clip, a: number, end: number): { k: number; b: number } {
  const sp = clipSpeed(clip);
  const pieceEnd = (k: number) => Math.min(end, clip.start + ((k + 1) * CHUNK) / sp - clip.in);
  let k = Math.floor(Math.max(0, toSource(clip, clip.in + (a - clip.start))) / CHUNK);
  // Rounding can leave `a` a hair before a chunk boundary (14.999999999999993 s into the
  // file): that piece would be empty and playback would never move on, so take the next chunk.
  if (pieceEnd(k) <= a + 1e-9 && pieceEnd(k) < end) k++;
  return { k, b: pieceEnd(k) };
}

function playable(p: Project, clip: Clip) {
  const media = findMedia(p, clip.mediaId);
  const track = findTrack(p, clip.trackId);
  if (!media?.hasAudio || track?.kind !== "audio" || clip.disabled || isRetimed(clip)) return null;
  if (media.status === "error" || media.status === "importing") return null;
  return { media, track };
}

export class AudioScheduler {
  private voices = new Map<string, Voice>();
  /** Clock anchor: timeline time `t` sounds at context time `ctx` (and was current at `perf`). */
  private anchor = { ctx: 0, t: 0, rate: 1, perf: 0 };
  private project: Project | null = null;
  private listening = false;
  private running = false;
  /** Diagnostics: pieces queued, and pieces queued after they were due (heard as a gap). */
  readonly stats = { pieces: 0, late: 0, maxLateMs: 0 };

  /** Context time at which timeline time `t` is heard. */
  private when(t: number) {
    return this.anchor.ctx + (t - this.anchor.t) / this.anchor.rate;
  }

  /** Delay between queuing a sound and hearing it. */
  get latency() {
    const c = audioContext();
    return (c.baseLatency || 0) + (c.outputLatency || (isWebKitGtk ? WEBKITGTK_OUTPUT_LATENCY : 0));
  }

  /** Timeline time being heard right now. */
  now(): number {
    const c = audioContext();
    // Until the context runs (autoplay rules, device busy) the wall clock keeps playback going, silently.
    if (c.state !== "running") return this.anchor.t + ((performance.now() - this.anchor.perf) / 1000) * this.anchor.rate;
    // Before the first sound is due the clock holds at the start.
    return Math.max(this.anchor.t, this.anchor.t + (c.currentTime - this.latency - this.anchor.ctx) * this.anchor.rate);
  }

  /** Starts the clock: timeline time `t` will be heard shortly (after decoding is in hand). */
  start(p: Project, t: number, rate: number) {
    this.stop();
    const c = audioContext();
    // A small head start lets the first chunks be queued before they are due.
    this.anchor = { ctx: c.currentTime + 0.05 + (c.baseLatency || 0) + (c.outputLatency || 0), t, rate, perf: performance.now() };
    this.project = p;
    this.running = true;
    if (!this.listening) {
      this.listening = true;
      // When sound becomes available mid-playback, carry on from where the wall clock got to.
      c.addEventListener("statechange", () => {
        if (!this.running || c.state !== "running" || !this.project) return;
        const a = this.anchor;
        this.start(this.project, a.t + ((performance.now() - a.perf) / 1000) * a.rate, a.rate);
      });
    }
    this.update(p, t);
  }

  stop() {
    this.running = false;
    // Nothing of this project may be queued again once playback has stopped (it may get closed).
    this.project = null;
    for (const v of this.voices.values()) this.silence(v);
    this.voices.clear();
  }

  private silence(v: Voice) {
    for (const s of v.sources) {
      try {
        s.stop();
      } catch {
        // Not started yet.
      }
      s.disconnect();
    }
    v.edge.disconnect();
    v.level.disconnect();
    v.pan.disconnect();
  }

  /** Decodes what playback from `t` will need first (called while paused, so play starts at once). */
  prefetch(p: Project, t: number) {
    for (const clip of effectiveAudioClips(p)) {
      if (!playable(p, clip) || clipEnd(clip) < t || clip.start > t + PREFETCH) continue;
      const media = findMedia(p, clip.mediaId)!;
      const { from, to } = sourceRange(clip, Math.max(t, clip.start), Math.min(clipEnd(clip), t + 2));
      for (let k = Math.floor(Math.max(0, from) / CHUNK); k * CHUNK < to; k++) readyChunk(media.path, k, clipDenoise(p, clip), stretchOf(clip));
    }
  }

  /** Called every frame while playing (forward). Queues audio up to the lookahead and follows levels. */
  update(p: Project, t: number) {
    if (!this.running || this.anchor.rate <= 0) return;
    this.project = p;
    const c = audioContext();
    if (c.state !== "running") return;
    const live = new Set<string>();
    for (const clip of effectiveAudioClips(p)) {
      const ok = playable(p, clip);
      const end = clipEnd(clip);
      if (!ok || end <= t || clip.start > t + PREFETCH) continue;
      const { media, track } = ok;
      // Prefetch further than we queue.
      const pre = sourceRange(clip, Math.max(t, clip.start), Math.min(end, t + PREFETCH));
      for (let k = Math.floor(Math.max(0, pre.from) / CHUNK); k * CHUNK < pre.to; k++) readyChunk(media.path, k, clipDenoise(p, clip), stretchOf(clip));
      if (clip.start > t + LOOKAHEAD) continue;
      live.add(clip.id);

      let v = this.voices.get(clip.id);
      if (v && (v.clip.start !== clip.start || v.clip.in !== clip.in || v.clip.out !== clip.out || v.clip.mediaId !== clip.mediaId)) {
        // Moved or trimmed while playing: start this clip afresh.
        this.silence(v);
        this.voices.delete(clip.id);
        v = undefined;
      }
      if (!v) {
        const edge = c.createGain();
        const level = c.createGain();
        const pan = c.createStereoPanner();
        edge.connect(level).connect(pan).connect(trackInput(clip.trackId));
        v = { clip, edge, level, pan, sources: [], queuedTo: Math.max(t, clip.start), started: false };
        this.voices.set(clip.id, v);
      }

      // Level for where the clip is now (or will start); short ramp avoids zipper noise.
      const at = Math.min(Math.max(t, clip.start), end);
      const gain = isAudible(p, track) ? resolveVolume(clip, at) * track.volume * duckGainAt(p, track, at) : 0;
      v.level.gain.setTargetAtTime(gain, c.currentTime, 0.015);
      v.pan.pan.setTargetAtTime(clip.pan ?? 0, c.currentTime, 0.015);

      // Queue chunk pieces from where we got to, up to the lookahead.
      const until = Math.min(end, t + LOOKAHEAD);
      while (v.queuedTo < until - 1e-6) {
        const a = v.queuedTo;
        // Whole pieces up to the chunk's end or the clip's end: joins only where they must be.
        const { k, b } = pieceAt(clip, a, end);
        if (b <= a) break; // never loop without moving on
        const buf = readyChunk(media.path, k, clipDenoise(p, clip), stretchOf(clip));
        if (buf === undefined) break; // still decoding; try next frame
        if (buf) this.queue(v, buf, k, a, b, !v.started, b >= end - 1e-6);
        v.started = true;
        v.queuedTo = b;
      }
    }
    for (const [id, v] of this.voices) {
      if (!live.has(id) && clipEnd(v.clip) <= t) {
        this.silence(v);
        this.voices.delete(id);
      }
    }
  }

  private queue(v: Voice, buf: AudioBuffer, k: number, a: number, b: number, first: boolean, last: boolean) {
    const c = audioContext();
    // Faster clips come decoded already stretched (keeping the pitch): their buffer holds
    // 1/speed seconds per source second and plays at the shuttle rate alone.
    const sp = clipSpeed(v.clip);
    const stretched = isStretched(stretchOf(v.clip));
    const scale = stretched ? 1 / sp : 1;
    const rate = this.anchor.rate;
    let when = this.when(a);
    let offset = toSource(v.clip, v.clip.in + (a - v.clip.start)) - k * CHUNK;
    let dur = (b - a) * sp;
    this.stats.pieces++;
    if (when < c.currentTime) {
      // Already due (decoding was late): skip what has passed.
      const late = (c.currentTime - when) * rate * sp;
      this.stats.late++;
      this.stats.maxLateMs = Math.max(this.stats.maxLateMs, late * 1000);
      when = c.currentTime;
      offset += late;
      dur -= late;
    }
    if (offset < 0) {
      // Before the start of the file (crossfade handles): wait it out in silence.
      when -= offset / (rate * sp);
      dur += offset;
      offset = 0;
    }
    const from = offset * scale;
    if (dur <= 0 || from >= buf.duration) return;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = stretched ? rate : rate * sp;
    let length = Math.min(dur * scale, buf.duration - from);
    let xf: GainNode | null = null;
    if (stretched) {
      // Overlap the next piece a little and cross-fade with it.
      xf = c.createGain();
      src.connect(xf).connect(v.edge);
      const joinEnd = when + length / rate;
      if (!first) {
        xf.gain.setValueAtTime(0, when);
        xf.gain.linearRampToValueAtTime(1, when + XFADE);
      }
      if (!last) {
        length = Math.min(length + XFADE * rate, buf.duration - from);
        xf.gain.setValueAtTime(1, joinEnd);
        xf.gain.linearRampToValueAtTime(0, joinEnd + XFADE);
      }
    } else {
      src.connect(v.edge);
    }
    src.start(when, from, length);
    v.sources.push(src);
    src.onended = () => {
      const i = v.sources.indexOf(src);
      if (i >= 0) v.sources.splice(i, 1);
      src.disconnect();
      xf?.disconnect();
    };
    const g = v.edge.gain;
    if (first) {
      g.setValueAtTime(0, when);
      g.linearRampToValueAtTime(1, when + EDGE / rate);
    }
    if (last) {
      const end = this.when(b);
      g.setValueAtTime(1, Math.max(when, end - EDGE / rate));
      g.linearRampToValueAtTime(0, end);
    }
  }
}
