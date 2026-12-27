// Ducking: a music track dips while someone speaks on the voice tracks. Speech is
// found from the voice clips' loudness readings ahead of time, so the dip can start
// a moment before the first word, and the preview and the export follow the same curve.
import { isAudible, fromDb } from "./audio";
import { findMedia, findTrack } from "edit-shared/model/ops";
import { autoThreshold, mergeSpans, speechSpans, type Span } from "./speech";
import { clipEnd, clipSpeed, toSource } from "edit-shared/model/time";
import type { Project, Track } from "edit-shared/model/project";

/** The dip starts this long before speech (seconds)… */
export const DUCK_ATTACK = 0.2;
/** …and recovers over this long after it. */
export const DUCK_RELEASE = 0.6;
/** Pauses in speech shorter than this keep the music down (no pumping between words). */
export const DUCK_HOLD = 0.8;
export const DEFAULT_DUCK_DEPTH = -12;

/** Loudness readings of a file: undefined while being measured, null when they can't be. */
export type LevelsOf = (path: string) => Float32Array | null | undefined;

/** Tracks a ducked track listens to: the chosen one, or every other audio track that isn't ducked itself. */
export function voiceTracks(p: Project, track: Track): Track[] {
  if (track.duck?.under) {
    const t = findTrack(p, track.duck.under);
    return t && t.id !== track.id ? [t] : [];
  }
  return p.tracks.filter((t) => t.kind === "audio" && t.id !== track.id && !t.duck);
}

/**
 * Timeline stretches where the voice tracks speak, joined across short pauses; null
 * while some readings are still being measured.
 */
export function voiceSpans(p: Project, track: Track, levelsOf: LevelsOf): Span[] | null {
  const spans: Span[] = [];
  let pending = false;
  for (const vt of voiceTracks(p, track)) {
    if (!isAudible(p, vt)) continue;
    for (const c of p.clips) {
      if (c.trackId !== vt.id || c.disabled || c.volume <= 0) continue;
      const media = findMedia(p, c.mediaId);
      if (!media?.hasAudio) continue;
      const levels = levelsOf(media.path);
      if (levels === undefined) pending = true;
      if (!levels) continue;
      const s0 = toSource(c, c.in);
      const s1 = toSource(c, c.out);
      const sp = clipSpeed(c);
      for (const s of speechSpans(levels, s0, s1, autoThreshold(levels, s0, s1))) {
        spans.push({ from: c.start + (s.from - s0) / sp, to: Math.min(clipEnd(c), c.start + (s.to - s0) / sp) });
      }
    }
  }
  if (pending) return null;
  // Joined when the dips would touch, so each span is one clean trapezoid.
  return mergeSpans(spans, Math.max(DUCK_HOLD, DUCK_ATTACK + DUCK_RELEASE));
}

/** How far down the music is at timeline time `t`, 0 (not at all) … 1 (the full depth). */
export function duckWeight(spans: Span[], t: number): number {
  let w = 0;
  for (const s of spans) {
    if (t < s.from - DUCK_ATTACK) break;
    w = Math.max(w, Math.min(1, (t - (s.from - DUCK_ATTACK)) / DUCK_ATTACK, (s.to + DUCK_RELEASE - t) / DUCK_RELEASE));
  }
  return Math.max(0, w);
}

/** Linear gain for a ducking weight. */
export const duckGain = (depthDb: number, w: number) => 1 - (1 - fromDb(depthDb)) * w;

const num = (v: number) => (Math.round(v * 1e6) / 1e6).toString();

/**
 * The same curve as an FFmpeg expression of a segment's own time `t`, where timeline time
 * is `t + offset`; only dips touching [from, to) (timeline seconds) are written out.
 */
export function duckExpression(spans: Span[], depthDb: number, offset: number, from: number, to: number): string {
  const T = `(t+${num(offset)})`;
  const terms = spans
    .filter((s) => s.to + DUCK_RELEASE > from && s.from - DUCK_ATTACK < to)
    .map((s) => `clip(min((${T}-${num(s.from - DUCK_ATTACK)})/${num(DUCK_ATTACK)},(${num(s.to + DUCK_RELEASE)}-${T})/${num(DUCK_RELEASE)}),0,1)`);
  if (!terms.length) return "1";
  return `(1-${num(1 - fromDb(depthDb))}*(${terms.join("+")}))`;
}
