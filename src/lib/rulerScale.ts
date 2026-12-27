// How the timeline ruler is divided at a given zoom: down to single frames when there is room.

const SECONDS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
/** Room a label needs, px. */
const LABEL_GAP = 84;
/** Least distance between ticks that are frames, px. */
const TICK_GAP = 6;

export interface RulerScale {
  /** Seconds between ticks. */
  tick: number;
  /** Every this many ticks has a label. */
  every: number;
  /** Labels name frames, not just seconds. */
  frames: boolean;
}

export function rulerScale(zoom: number, fps: number): RulerScale {
  const base = Math.round(fps);
  const frame = zoom / fps;
  // Only divisions that meet the full seconds.
  const parts = Array.from({ length: base - 1 }, (_, i) => i + 1).filter((n) => base % n === 0);
  const label = parts.find((n) => n * frame >= LABEL_GAP);
  if (label) {
    const minor = parts.find((n) => label % n === 0 && n * frame >= TICK_GAP) ?? label;
    return { tick: minor / fps, every: label / minor, frames: true };
  }
  const step = SECONDS.find((s) => s * zoom >= LABEL_GAP) ?? 3600;
  if (step === 1) {
    const minor = parts.find((n) => n * frame >= TICK_GAP);
    if (minor) return { tick: minor / base, every: base / minor, frames: false };
  }
  const every = step % 5 === 0 ? 5 : 2;
  return { tick: step / every, every, frames: false };
}
