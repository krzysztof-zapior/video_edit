// Where there is speech and where there is silence, worked out from a file's loudness
// readings (RMS in dB for every LEVEL_WINDOW seconds, see the audio_levels command).
// Used by "Remove silence", ducking and the noise floor of noise reduction.

/** Seconds per loudness reading. */
export const LEVEL_WINDOW = 0.02;

/** A stretch of time, seconds. */
export interface Span {
  from: number;
  to: number;
}

/** Readings within [from, to) source seconds, ignoring digital silence (-100 dB). */
function readings(levels: Float32Array, from: number, to: number): number[] {
  const out: number[] = [];
  const i1 = Math.min(levels.length, Math.ceil(to / LEVEL_WINDOW));
  for (let i = Math.max(0, Math.floor(from / LEVEL_WINDOW)); i < i1; i++) if (levels[i] > -95) out.push(levels[i]);
  return out.sort((a, b) => a - b);
}

const percentile = (sorted: number[], q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : -100);

/** Level of the background between words (hiss, room tone), dB. */
export function noiseFloor(levels: Float32Array, from = 0, to = Infinity): number {
  return percentile(readings(levels, from, to), 0.1);
}

/**
 * The level that separates speech from pauses: a third of the way from the background
 * to the voice (at least 6 dB above the background), in whole dB.
 */
export function autoThreshold(levels: Float32Array, from = 0, to = Infinity): number {
  const r = readings(levels, from, to);
  const floor = percentile(r, 0.1);
  const voice = percentile(r, 0.9);
  return Math.round(Math.min(-15, Math.max(-70, floor + Math.max(6, (voice - floor) * 0.35))));
}

/** Stretches of [from, to) quieter than `threshold` dB for at least `minLength` seconds. */
export function quietSpans(levels: Float32Array, from: number, to: number, threshold: number, minLength: number): Span[] {
  const out: Span[] = [];
  const i0 = Math.max(0, Math.floor(from / LEVEL_WINDOW));
  const i1 = Math.ceil(to / LEVEL_WINDOW);
  let start = -1;
  const close = (i: number) => {
    if (start < 0) return;
    const a = Math.max(from, start * LEVEL_WINDOW);
    const b = Math.min(to, i * LEVEL_WINDOW);
    if (b - a >= minLength - 1e-9) out.push({ from: a, to: b });
    start = -1;
  };
  for (let i = i0; i < i1; i++) {
    // Past the end of the file counts as quiet.
    const quiet = i >= levels.length || levels[i] < threshold;
    if (quiet && start < 0) start = i;
    if (!quiet) close(i);
  }
  close(i1);
  return out;
}

export interface SilenceOptions {
  /** dB below which it counts as silence. */
  threshold: number;
  /** Shortest pause that is cut, seconds. */
  minLength: number;
  /** Silence kept next to speech, seconds, so words aren't clipped. */
  margin: number;
}

/** What "Remove silence" takes out of [from, to): the pauses, less a margin next to speech (all of it at the ends). */
export function silenceCuts(levels: Float32Array, from: number, to: number, o: SilenceOptions): Span[] {
  const out: Span[] = [];
  for (const q of quietSpans(levels, from, to, o.threshold, o.minLength)) {
    const a = q.from <= from + 1e-6 ? from : q.from + o.margin;
    const b = q.to >= to - 1e-6 ? to : q.to - o.margin;
    if (b - a > 0.05) out.push({ from: a, to: b });
  }
  return out;
}

/** Speech in [from, to): everything but pauses of at least `minPause` seconds. */
export function speechSpans(levels: Float32Array, from: number, to: number, threshold: number, minPause = 0.3): Span[] {
  const out: Span[] = [];
  let at = from;
  for (const q of quietSpans(levels, from, to, threshold, minPause)) {
    if (q.from - at > 1e-6) out.push({ from: at, to: q.from });
    at = q.to;
  }
  if (to - at > 1e-6) out.push({ from: at, to });
  return out;
}

/** Sorts spans and joins those less than `gap` seconds apart. */
export function mergeSpans(spans: Span[], gap = 0): Span[] {
  const out: Span[] = [];
  for (const s of [...spans].sort((a, b) => a.from - b.from)) {
    const last = out[out.length - 1];
    if (last && s.from - last.to <= gap) last.to = Math.max(last.to, s.to);
    else out.push({ ...s });
  }
  return out;
}
