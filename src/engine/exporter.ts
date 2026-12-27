// Offline render: draws every frame exactly and streams it to FFmpeg.
import i18n from "../i18n";
import { backend, type AudioSegment, type ExportJob } from "../lib/backend";
import { volumeExpression } from "edit-shared/model/animation";
import { duckExpression } from "../model/duck";
import { isRetimed } from "edit-shared/model/retime";
import { clipDenoise, duckSpansFor, measureAll } from "./levels";
import { findMedia, findTrack, projectDuration, tracksOf } from "edit-shared/model/ops";
import { busFilters, isAudible, masterFilters, panFilter, type ChannelLayout } from "../model/audio";
import { effectiveAudioClips } from "edit-shared/model/transitions";
import { clipEnd, clipSpeed, fpsRational, toSource } from "edit-shared/model/time";
import type { Clip, MediaItem, Project } from "edit-shared/model/project";
import { Compositor, sourcesAt, type OutputFormat, renderCanvas } from "edit-shared/engine/compositor";
import { FrameSocket } from "./frameSocket";
import { loadLut } from "./luts";
import { SourcePool, seekExact } from "./sources";
import { FrameSource, frameStats } from "edit-shared/engine/frameSource";
import { canDecode, videoIndex } from "edit-shared/engine/videoIndex";

export interface ExportSettings {
  output: string;
  encoder: string;
  quality: ExportJob["quality"];
  /** Target video bitrate in kbit/s; replaces the quality level when set. */
  videoBitrate?: number;
  audioBitrate: number;
  /** Timeline range to render, seconds; whole timeline when omitted. */
  range?: { from: number; to: number };
  /** Output size and framing; the timeline's own size when omitted. */
  format?: OutputFormat;
  /** Stereo, the same mono mix on both channels, or a single mono channel. */
  channels?: ChannelLayout;
  /** Integrated loudness to bring the mix to, LUFS (-14 for YouTube/TikTok); unset = as mixed. */
  loudness?: number | null;
  /** Decode video only through <video> elements (comparison in self-tests). */
  legacyVideo?: boolean;
  /** Send RGBA frames and let FFmpeg convert them (comparison in self-tests). */
  legacyReadback?: boolean;
  /** Self-tests: FFmpeg takes this long (ms) to accept each of the first 60 frames, as when it is slow to start. */
  slowStart?: number;
  /** Self-tests: restart every decoder at this frame, as after a lost frame. */
  restartAt?: number;
}

export interface ExportProgress {
  frame: number;
  total: number;
  /** Frames rendered per second of wall time. */
  speed: number;
  /** Seconds remaining. */
  eta: number;
  /** Cumulative milliseconds per stage, for diagnosing slow renders. */
  timings: { decode: number; draw: number; readback: number; send: number };
}

export interface ExportHandle {
  cancelled: boolean;
}

/** Frames that may be read back or on their way to FFmpeg at once. */
const MAX_IN_FLIGHT = 3;

/** Seeks land a hair after the frame's timestamp so rounding never shows the previous frame. */
const SEEK_EPSILON = 0.001;

/** Audio clips as FFmpeg mix inputs, clipped to [from, to) and positioned relative to `from`. */
export function audioSegments(p: Project, from = 0, to = Infinity): AudioSegment[] {
  const segments: AudioSegment[] = [];
  for (const clip of effectiveAudioClips(p)) {
    const track = findTrack(p, clip.trackId);
    const media = findMedia(p, clip.mediaId);
    if (!track || track.kind !== "audio" || !isAudible(p, track) || clip.disabled || !media?.hasAudio || isRetimed(clip)) continue;
    if (media.status === "error") continue;
    // Ducking needs every voice file measured first (measureAll); until then it's left out.
    const duck = track.duck ? duckSpansFor(p, track) : null;
    const animated = !!(clip.keyframes?.volume?.length || clip.fadeIn || clip.fadeOut || duck?.length);
    const volume = clip.volume * track.volume;
    if (!animated && volume <= 0) continue;
    const start = Math.max(clip.start, from);
    const end = Math.min(clipEnd(clip), to);
    if (end - start <= 1e-6) continue;
    // FFmpeg reads the original file, never the preview copy.
    segments.push({
      path: media.path,
      sourceIn: toSource(clip, clip.in + (start - clip.start)),
      duration: end - start,
      speed: clipSpeed(clip) !== 1 ? clipSpeed(clip) : undefined,
      start: start - from,
      volume,
      volumeExpr: animated
        ? volumeExpression(clip, start - clip.start, track.volume) + (duck?.length ? `*${duckExpression(duck, track.duck!.depth, start, start, end)}` : "")
        : undefined,
      denoise: clipDenoise(p, clip),
      pitch: clip.pitch || undefined,
      formant: clip.pitch ? !!clip.formant : undefined,
      bus: tracksOf(p, "audio").indexOf(track),
      filter: panFilter(clip.pan ?? 0) || undefined,
    });
  }
  return segments;
}

/** Even pixel size H.264/HEVC accept. */
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export async function exportProject(
  p: Project,
  settings: ExportSettings,
  handle: ExportHandle,
  onProgress: (pr: ExportProgress) => void,
): Promise<string> {
  const width = even(settings.format?.width ?? p.settings.width);
  const height = even(settings.format?.height ?? p.settings.height);
  const [fpsNum, fpsDen] = fpsRational(p.settings.fps);
  const from = settings.range?.from ?? 0;
  const to = settings.range?.to ?? projectDuration(p);
  const total = Math.ceil(((to - from) * fpsNum) / fpsDen - 1e-6);
  if (total <= 0) throw new Error("Nothing to render: the timeline or the in/out range is empty.");

  // Noise reduction and ducking need the loudness readings of the files involved.
  await measureAll(p);
  const job: ExportJob = {
    output: settings.output,
    width,
    height,
    fpsNum,
    fpsDen,
    duration: (total * fpsDen) / fpsNum,
    encoder: settings.encoder,
    quality: settings.quality,
    videoBitrate: settings.videoBitrate,
    audioBitrate: settings.audioBitrate,
    flipVertical: true,
    // The GPU packs yuv420p when the size allows: a third of the bytes to move, nothing for FFmpeg to convert.
    inputFormat: settings.legacyReadback || !Compositor.canReadYuv(width, height) ? "rgba" : "yuv420p",
    audio: audioSegments(p, from, to),
    buses: tracksOf(p, "audio").map(busFilters),
    master: masterFilters(p, settings.channels),
    audioChannels: settings.channels === "mono" ? 1 : 2,
  };

  if (settings.loudness && job.audio.length) {
    // Two passes: FFmpeg measures the whole mix first, then the export corrects it exactly.
    const norm = await backend.loudnessFilter(job, settings.loudness);
    if (norm) job.master = job.master ? `${job.master},${norm}` : norm;
  }

  const lutPaths = new Set(p.clips.map((c) => c.grade?.lut?.path).filter((x): x is string => !!x));
  await Promise.all([...lutPaths].map((path) => loadLut(path)));

  const pool = new SourcePool();
  const compositor = new Compositor(renderCanvas(width, height));

  // Exact frames straight from the files (WebCodecs) where possible; <video> elements otherwise.
  const decodePath = (m: MediaItem) => m.playbackPath ?? m.path;
  const decodable = new Map<string, boolean>();
  for (const m of p.media) {
    if (m.kind !== "video" || m.status === "error") continue;
    const path = decodePath(m);
    decodable.set(path, !settings.legacyVideo && (await canDecode(path)) && !!(await videoIndex(path)));
  }
  let wake: (() => void) | null = null;
  const sources = new Map<string, { src: FrameSource; used: number }>();
  const frameSource = async (clip: Clip, media: MediaItem): Promise<FrameSource | null> => {
    const path = decodePath(media);
    if (!decodable.get(path)) return null;
    let e = sources.get(clip.id);
    if (!e) {
      e = { src: new FrameSource(path, (await videoIndex(path))!, () => wake?.()), used: 0 };
      sources.set(clip.id, e);
    }
    return e.src;
  };
  /** Decodes up to the exact frame for `time`; null when this clip has to use its <video> element. */
  const exactFrame = async (clip: Clip, media: MediaItem, time: number, n: number): Promise<VideoFrame | null> => {
    const src = await frameSource(clip, media);
    if (!src) return null;
    sources.get(clip.id)!.used = n;
    if (settings.restartAt === n) src.restart(time);
    src.want(time, 0.3);
    const t0 = performance.now();
    for (;;) {
      const f = src.exactFrameAt(time);
      if (f) return f;
      if (src.failed || performance.now() - t0 > 5000) {
        // The decoder gave up on this file: finish the export through <video> instead of hanging.
        frameStats.lastStall = `frame ${n} wants ${(time * 1000).toFixed(1)} ms of ${media.name}: ${src.debug()}`;
        decodable.set(decodePath(media), false);
        src.close();
        sources.delete(clip.id);
        return null;
      }
      await new Promise<void>((r) => {
        wake = r;
        setTimeout(r, 20);
      });
    }
  };
  const frames = new Map<string, VideoFrame>();
  const format = settings.format ? { ...settings.format, width, height } : undefined;

  // A file open in a player is locked: FFmpeg would only stop halfway with a vague error.
  if (!(await backend.fileWritable(job.output))) throw new Error(i18n.t("deliver.locked", { path: job.output }));
  await backend.exportStart(job);
  const socket = await FrameSocket.open();
  let sent = 0;
  const sendFrame = async (rgba: Uint8Array<ArrayBuffer>) => {
    if (settings.slowStart && sent++ < 60) await new Promise((r) => setTimeout(r, settings.slowStart));
    return socket ? socket.send(rgba) : backend.exportFrame(rgba);
  };
  // Each entry reads a frame back from the GPU, then hands it to FFmpeg, in order.
  const inFlight: Promise<void>[] = [];
  let chain: Promise<void> = Promise.resolve();
  const started = performance.now();
  const timings = { decode: 0, draw: 0, readback: 0, send: 0 };
  let mark = performance.now();
  const lap = (key: keyof typeof timings) => {
    const now = performance.now();
    timings[key] += now - mark;
    mark = now;
  };

  try {
    for (let n = 0; n < total; n++) {
      if (handle.cancelled) throw new CancelledError();
      const t = from + (n * fpsDen) / fpsNum;
      mark = performance.now();

      frames.clear();
      await Promise.all(
        sourcesAt(p, t).map(async ({ clip, media, time }) => {
          const f = await exactFrame(clip, media, time, n);
          if (f) frames.set(clip.id, f);
          else await seekExact(pool.video(clip, media), time + SEEK_EPSILON);
        }),
      );
      // Decoders of clips that are over free their frames.
      for (const [id, e] of sources) {
        if (n - e.used > 2) {
          e.src.close();
          sources.delete(id);
          compositor.forgetFrames(id);
        }
      }
      await Promise.all(
        p.clips
          .map((c) => findMedia(p, c.mediaId))
          .filter((m) => m?.kind === "image")
          .map(async (m) => {
            const img = pool.image(m!);
            if (!img.complete || !img.naturalWidth) await img.decode();
          }),
      );
      lap("decode");

      compositor.render(p, t, width, height, {
        output: format,
        resolve: (clip, media) =>
          media.kind === "image" ? pool.image(media) : media.kind === "video" ? (frames.get(clip.id) ?? pool.video(clip, media)) : null,
        rotation: (clip) => sources.get(clip.id)?.src.idx.rotation ?? 0,
      });
      lap("draw");

      if (inFlight.length >= MAX_IN_FLIGHT) await inFlight.shift();
      lap("readback");
      const pixels = job.inputFormat === "yuv420p" ? compositor.readYuv420() : compositor.readPixels();
      // Frames must reach FFmpeg in order, so sends are chained.
      chain = chain.then(async () => sendFrame(await pixels));
      inFlight.push(chain);
      lap("send");

      const elapsed = (performance.now() - started) / 1000;
      const speed = (n + 1) / Math.max(elapsed, 1e-3);
      onProgress({ frame: n + 1, total, speed, eta: (total - n - 1) / speed, timings });
    }
    await chain;
    return await backend.exportFinish();
  } catch (e) {
    await chain.catch(() => {});
    if (e instanceof CancelledError) {
      await backend.exportCancel().catch(() => {});
      throw e;
    }
    // FFmpeg may have stopped on its own: finishing collects its error message.
    const log = await backend.exportFinish().then(
      () => "",
      (err) => String(err),
    );
    throw log && log !== String(e) ? new Error(`${e instanceof Error ? e.message : String(e)}\n${log}`) : e;
  } finally {
    socket?.close();
    for (const e of sources.values()) e.src.close();
    pool.dispose();
    compositor.dispose();
  }
}

export class CancelledError extends Error {
  constructor() {
    super("Export cancelled");
  }
}
