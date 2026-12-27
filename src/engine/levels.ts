// Loudness readings of media files (see the audio_levels command), measured once per
// file and kept for the session. Silence removal, ducking and noise reduction use them.
import { backend } from "../lib/backend";
import { denoiseFilter } from "../model/audio";
import { duckGain, duckWeight, voiceSpans } from "../model/duck";
import { noiseFloor, type Span } from "../model/speech";
import type { Clip, Project, Track } from "edit-shared/model/project";
import { findMedia } from "edit-shared/model/ops";

const loading = new Map<string, Promise<Float32Array | null>>();
const done = new Map<string, Float32Array | null>();
const listeners = new Set<() => void>();
let version = 0;

/** Readings of a file, measuring them on first use. */
export function loadLevels(path: string): Promise<Float32Array | null> {
  let p = loading.get(path);
  if (!p) {
    p = backend
      .audioLevels(path)
      .then((bytes) => new Float32Array(bytes))
      .catch(() => null)
      .then((levels) => {
        done.set(path, levels);
        version++;
        listeners.forEach((l) => l());
        return levels;
      });
    loading.set(path, p);
  }
  return p;
}

/** Readings if measured (null: they can't be); undefined while measuring, which starts it. */
export function levelsOf(path: string): Float32Array | null | undefined {
  if (done.has(path)) return done.get(path);
  void loadLevels(path);
  return undefined;
}

/** Changes whenever new readings arrive (for caches and React). */
export const levelsVersion = () => version;
export function onLevels(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The noise reduction filter of a clip, once its file's background level is known. */
export function clipDenoise(p: Project, c: Clip): string | undefined {
  if (!c.denoise) return undefined;
  const media = findMedia(p, c.mediaId);
  const levels = media && levelsOf(media.path);
  return levels ? denoiseFilter(c.denoise, noiseFloor(levels)) : undefined;
}

/** Measures every file that noise reduction or ducking in `p` depends on (before a render). */
export async function measureAll(p: Project) {
  const ducking = p.tracks.some((t) => t.kind === "audio" && t.duck);
  const paths = new Set<string>();
  for (const c of p.clips) {
    const media = findMedia(p, c.mediaId);
    if (media?.hasAudio && (c.denoise || ducking)) paths.add(media.path);
  }
  await Promise.all([...paths].map(loadLevels));
}

const duckCache = new WeakMap<Project, Map<string, { version: number; spans: Span[] | null }>>();

/** Where a ducked track dips (see voiceSpans), cached per project state; null while measuring. */
export function duckSpansFor(p: Project, track: Track): Span[] | null {
  let m = duckCache.get(p);
  if (!m) duckCache.set(p, (m = new Map()));
  const hit = m.get(track.id);
  if (hit && hit.version === version) return hit.spans;
  const spans = voiceSpans(p, track, levelsOf);
  m.set(track.id, { version, spans });
  return spans;
}

/** Ducking gain of a track at timeline time `t` (1 when not ducked). */
export function duckGainAt(p: Project, track: Track, t: number): number {
  if (!track.duck) return 1;
  const spans = duckSpansFor(p, track);
  return spans ? duckGain(track.duck.depth, duckWeight(spans, t)) : 1;
}
