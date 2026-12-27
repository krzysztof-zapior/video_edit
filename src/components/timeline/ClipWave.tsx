import { useEffect, useReducer, useRef } from "react";
import { onPeaks, PEAK_WINDOW, peaksOf } from "../../engine/peaks";
import { clipSpeed } from "edit-shared/model/time";
import type { Clip } from "edit-shared/model/project";

const COLOR = "#7fd6ac";
/** Decibels shown below the file's loudest moment (readings are 60 dB in 255 steps). */
const RANGE = (42 / 60) * 255;

const loudest = new WeakMap<Uint8Array, number>();
/** The file's loudest reading: the waveform's full height, so quiet recordings fill the lane too. */
function maxOf(peaks: Uint8Array): number {
  let m = loudest.get(peaks);
  if (m === undefined) {
    m = 0;
    for (const v of peaks) if (v > m) m = v;
    loudest.set(peaks, m);
  }
  return m;
}

/**
 * An audio clip's waveform, drawn from the file's peak readings for just the part in view,
 * so it stays sharp at any zoom however long the file is. `fallback` shows until they're read.
 */
export function ClipWave({ clip, path, zoom, fallback }: { clip: Clip; path: string; zoom: number; fallback: React.ReactNode }) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const peaks = path ? peaksOf(path) : null;
  useEffect(() => onPeaks(refresh), []);

  useEffect(() => {
    const el = box.current;
    const cv = canvas.current;
    if (!el || !cv || !peaks) return;
    const scroller = el.closest<HTMLElement>(".timeline-scroll");
    const speed = clipSpeed(clip);
    let frame = 0;
    const draw = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const view = scroller?.getBoundingClientRect() ?? { left: 0, right: window.innerWidth };
      const from = Math.max(0, Math.floor(view.left - r.left));
      const to = Math.min(r.width, Math.ceil(view.right - r.left));
      const w = to - from;
      if (w <= 0 || r.height <= 0) {
        cv.style.display = "none";
        return;
      }
      const dpr = window.devicePixelRatio || 1;
      cv.style.display = "";
      cv.style.left = from + "px";
      cv.style.width = w + "px";
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(r.height * dpr);
      const g = cv.getContext("2d")!;
      g.clearRect(0, 0, cv.width, cv.height);
      g.fillStyle = COLOR;
      const mid = cv.height / 2;
      const top = maxOf(peaks);
      const floor = top - RANGE;
      // Each device pixel shows the loudest reading of the stretch of source it covers.
      const perPx = speed / (zoom * dpr) / PEAK_WINDOW;
      for (let x = 0; x < cv.width; x++) {
        const s = (clip.in + ((from + x / dpr) / zoom) * speed) / PEAK_WINDOW;
        const a = Math.floor(s);
        const b = Math.max(a + 1, Math.floor(s + perPx));
        let v = 0;
        for (let i = a; i < b && i < peaks.length; i++) if (peaks[i] > v) v = peaks[i];
        if (v <= floor) continue;
        const h = Math.max(0.5, ((v - floor) / RANGE) * mid * 0.95);
        g.fillRect(x, mid - h, 1, h * 2);
      }
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    draw();
    scroller?.addEventListener("scroll", later, { passive: true });
    const ro = new ResizeObserver(later);
    ro.observe(el);
    if (scroller) ro.observe(scroller);
    return () => {
      cancelAnimationFrame(frame);
      scroller?.removeEventListener("scroll", later);
      ro.disconnect();
    };
  }, [peaks, clip, zoom]);

  if (!peaks) return <>{fallback}</>;
  return (
    <div ref={box} className="clip-wave-live">
      <canvas ref={canvas} />
    </div>
  );
}
