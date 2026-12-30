import { useEffect, useRef } from "react";
import { LEVEL_STEP, livePeaks, useRecorder } from "../../engine/recorder";
import { useEditor } from "../../store/editor";

/** Widest stretch of the live waveform drawn, px: the end of the take is what one watches. */
const MAX_CANVAS = 1600;

/** The take being recorded, growing on its track with a live waveform. */
export function RecordingBlock({ trackId, zoom }: { trackId: string; zoom: number }) {
  const shown = useRecorder((s) => s.trackId === trackId && (s.phase === "recording" || s.phase === "saving"));
  return shown ? <Block zoom={zoom} /> : null;
}

function Block({ zoom }: { zoom: number }) {
  const from = useRecorder((s) => s.from);
  const playhead = useEditor((s) => s.playhead);
  const ref = useRef<HTMLCanvasElement>(null);
  const width = Math.max(2, (playhead - from) * zoom);
  const canvasWidth = Math.min(MAX_CANVAS, Math.ceil(width));

  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const h = c.clientHeight;
    c.width = canvasWidth;
    c.height = h;
    g.fillStyle = "rgba(255, 255, 255, 0.75)";
    const live = livePeaks();
    for (let x = 0; x < canvasWidth; x++) {
      const time = live.in + (width - canvasWidth + x) / zoom;
      const p = live.peaks[Math.floor(time / LEVEL_STEP)] ?? 0;
      const bar = Math.max(1, Math.sqrt(p) * (h - 4));
      g.fillRect(x, (h - bar) / 2, 1, bar);
    }
  }, [canvasWidth, width, zoom, playhead]);

  return (
    <div className="recording-block" style={{ left: from * zoom, width }}>
      <canvas ref={ref} style={{ width: canvasWidth }} />
    </div>
  );
}
