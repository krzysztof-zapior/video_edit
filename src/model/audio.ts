// Mixer model shared by the preview audio graph (Web Audio) and the export (FFmpeg),
// so both process sound the same way.
import type { DenoiseLevel, Project, Track, TrackComp, TrackEq } from "edit-shared/model/project";

export const MIN_DB = -60;
export const toDb = (gain: number) => (gain <= 0 ? -Infinity : 20 * Math.log10(gain));
export const fromDb = (db: number) => (db <= MIN_DB ? 0 : Math.pow(10, db / 20));

export function defaultEq(): TrackEq {
  return {
    enabled: true,
    highPass: { on: false, freq: 80 },
    low: { freq: 120, gain: 0 },
    mid: { freq: 1000, gain: 0, q: 1 },
    high: { freq: 8000, gain: 0 },
  };
}

export function defaultComp(): TrackComp {
  return { enabled: true, threshold: -18, ratio: 3, attack: 10, release: 200, makeup: 0 };
}

export const eqActive = (eq?: TrackEq) =>
  !!eq && eq.enabled && (eq.highPass.on || eq.low.gain !== 0 || eq.mid.gain !== 0 || eq.high.gain !== 0);
export const compActive = (c?: TrackComp) => !!c && c.enabled;

/** True when the track should be heard, honouring mute and solo. */
export function isAudible(p: Project, track: Track): boolean {
  if (track.muted) return false;
  const soloing = p.tracks.some((t) => t.kind === "audio" && t.solo);
  return !soloing || !!track.solo;
}

/**
 * Stereo balance as a 2×2 matrix [[L←L, L←R], [R←L, R←R]], exactly the Web Audio
 * StereoPannerNode rule for stereo input, so FFmpeg's `pan` filter can reproduce it.
 */
export function panMatrix(pan: number): [[number, number], [number, number]] {
  const p = Math.min(1, Math.max(-1, pan));
  if (p <= 0) {
    const x = (p + 1) * (Math.PI / 2);
    return [
      [1, Math.cos(x)],
      [0, Math.sin(x)],
    ];
  }
  const x = p * (Math.PI / 2);
  return [
    [Math.cos(x), 0],
    [Math.sin(x), 1],
  ];
}

const f = (v: number) => v.toFixed(6);

/**
 * FFmpeg filters for a track bus (after its clips are mixed): EQ, compressor, pan.
 * Filter shapes match Web Audio's BiquadFilterNode (RBJ cookbook, shelf slope 1).
 * Returns an empty string when the bus is a straight wire.
 */
export function busFilters(track: Track): string {
  const parts: string[] = [];
  const eq = track.eq;
  if (eqActive(eq) && eq) {
    if (eq.highPass.on) parts.push(`highpass=f=${f(eq.highPass.freq)}:t=q:w=0.707107`);
    if (eq.low.gain) parts.push(`lowshelf=f=${f(eq.low.freq)}:g=${f(eq.low.gain)}:t=s:w=1`);
    if (eq.mid.gain) parts.push(`equalizer=f=${f(eq.mid.freq)}:t=q:w=${f(eq.mid.q)}:g=${f(eq.mid.gain)}`);
    if (eq.high.gain) parts.push(`highshelf=f=${f(eq.high.freq)}:g=${f(eq.high.gain)}:t=s:w=1`);
  }
  const c = track.comp;
  if (compActive(c) && c) {
    parts.push(
      `acompressor=threshold=${f(fromDb(c.threshold))}:ratio=${f(Math.max(1, c.ratio))}:attack=${f(Math.max(0.01, c.attack))}:release=${f(Math.max(0.01, c.release))}:knee=2.8:makeup=${f(Math.max(1, fromDb(c.makeup)))}`,
    );
  }
  const pan = panFilter(track.pan ?? 0);
  if (pan) parts.push(pan);
  return parts.join(",");
}

/** FFmpeg `pan` filter placing stereo sound like a StereoPannerNode; "" when centred. */
export function panFilter(pan: number): string {
  if (Math.abs(pan) <= 1e-4) return "";
  const f = (v: number) => v.toFixed(6);
  const [[ll, lr], [rl, rr]] = panMatrix(pan);
  return `pan=stereo|c0=${f(ll)}*c0+${f(lr)}*c1|c1=${f(rl)}*c0+${f(rr)}*c1`;
}

export type ChannelLayout = "stereo" | "dualMono" | "mono";

/** Both channels become their average: identical left and right (or one mono channel). */
export const MONO_DOWNMIX = "pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1";

/** FFmpeg filters for the master bus. */
export function masterFilters(p: Project, layout: ChannelLayout = "stereo"): string {
  const v = p.masterVolume ?? 1;
  const parts: string[] = [];
  if (Math.abs(v - 1) > 1e-6) parts.push(`volume=${f(v)}`);
  if (layout !== "stereo") parts.push(MONO_DOWNMIX);
  return parts.join(",");
}

/** Noise reduction per strength, dB. */
const DENOISE_NR: Record<DenoiseLevel, number> = { light: 10, medium: 18, strong: 28 };

/**
 * FFmpeg filters that clean a clip's sound: rumble below 70 Hz goes, then spectral noise
 * reduction against the file's background level `floorDb`. Its noise floor is fixed
 * (not tracked), so stretches filtered separately join seamlessly (see FILTER_PREROLL).
 */
export function denoiseFilter(level: DenoiseLevel, floorDb: number): string {
  // afftdn reads its noise floor about 10 dB above the RMS level of the background (measured).
  const nf = Math.round(Math.min(-20, Math.max(-80, floorDb + 10)));
  return `highpass=f=70,afftdn=nr=${DENOISE_NR[level]}:nf=${nf}`;
}
