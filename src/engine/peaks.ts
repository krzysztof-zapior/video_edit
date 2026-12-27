// Waveform readings of media files (see the audio_peaks command): the peak of every 5 ms
// on a decibel scale, one byte each. Read once per file and kept for the session.
import { backend } from "../lib/backend";

/** Seconds per reading (PEAK_WINDOW on the Rust side). */
export const PEAK_WINDOW = 0.005;

const loading = new Set<string>();
const done = new Map<string, Uint8Array | null>();
const listeners = new Set<() => void>();

/** Readings if read (null: they can't be); undefined while reading, which starts it. */
export function peaksOf(path: string): Uint8Array | null | undefined {
  if (done.has(path)) return done.get(path);
  if (!loading.has(path)) {
    loading.add(path);
    void backend
      .audioPeaks(path)
      .then((bytes) => new Uint8Array(bytes))
      .catch(() => null)
      .then((peaks) => {
        done.set(path, peaks);
        listeners.forEach((l) => l());
      });
  }
  return undefined;
}

export function onPeaks(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
