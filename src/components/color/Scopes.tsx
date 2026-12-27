import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { player } from "../../engine/player";

export type ScopeKind = "waveform" | "parade" | "vectorscope" | "histogram";
const KINDS: ScopeKind[] = ["waveform", "parade", "vectorscope", "histogram"];

const W = 512;
const H = 256;

/** Plots accumulated hits with a log curve so faint traces stay visible. */
function plot(ctx: CanvasRenderingContext2D, hits: Float32Array, w: number, h: number, colour: (i: number) => [number, number, number]) {
  let max = 0;
  for (const v of hits) if (v > max) max = v;
  const img = ctx.createImageData(w, h);
  const norm = 1 / Math.log1p(max || 1);
  for (let i = 0; i < w * h; i++) {
    const v = hits[i];
    if (!v) continue;
    const a = Math.min(1, Math.log1p(v) * norm * 1.4);
    const [r, g, b] = colour(i);
    img.data[i * 4] = r * a;
    img.data[i * 4 + 1] = g * a;
    img.data[i * 4 + 2] = b * a;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

function draw(kind: ScopeKind, ctx: CanvasRenderingContext2D, px: Uint8Array, sw: number, sh: number) {
  ctx.fillStyle = "#0b0b0d";
  ctx.fillRect(0, 0, W, H);
  const n = sw * sh;

  if (kind === "waveform" || kind === "parade") {
    const parade = kind === "parade";
    const hits = new Float32Array(W * H);
    const chan = new Uint8Array(W * H);
    const colW = parade ? W / 3 : W;
    for (let i = 0; i < n; i++) {
      const x = i % sw;
      const r = px[i * 4];
      const g = px[i * 4 + 1];
      const b = px[i * 4 + 2];
      if (parade) {
        [r, g, b].forEach((v, c) => {
          const col = Math.floor(c * colW + (x / sw) * colW);
          const row = H - 1 - Math.floor((v / 255) * (H - 1));
          hits[row * W + col]++;
          chan[row * W + col] = c;
        });
      } else {
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const col = Math.floor((x / sw) * W);
        const row = H - 1 - Math.floor((y / 255) * (H - 1));
        hits[row * W + col]++;
      }
    }
    const tints: [number, number, number][] = [[255, 90, 80], [90, 230, 110], [90, 140, 255]];
    plot(ctx, hits, W, H, (i) => (parade ? tints[chan[i]] : [140, 255, 160]));
    // Graticule at 0, 25, 50, 75 and 100 %.
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.font = "10px system-ui";
    for (const p of [0, 25, 50, 75, 100]) {
      const y = H - 1 - (p / 100) * (H - 1);
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(W, y + 0.5);
      ctx.stroke();
      ctx.fillText(String(p), 2, Math.min(H - 2, Math.max(10, y - 2)));
    }
    if (parade) {
      for (const x of [W / 3, (2 * W) / 3]) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, H);
        ctx.stroke();
      }
    }
    return;
  }

  if (kind === "vectorscope") {
    const size = H;
    const ox = (W - size) / 2;
    const hits = new Float32Array(W * H);
    const col = new Uint8Array(W * H * 3);
    for (let i = 0; i < n; i++) {
      const r = px[i * 4] / 255;
      const g = px[i * 4 + 1] / 255;
      const b = px[i * 4 + 2] / 255;
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const cb = (b - y) / 1.8556;
      const cr = (r - y) / 1.5748;
      const x = Math.round(ox + size / 2 + cb * size * 0.95);
      const yy = Math.round(size / 2 - cr * size * 0.95);
      if (x < 0 || x >= W || yy < 0 || yy >= H) continue;
      const k = yy * W + x;
      hits[k]++;
      col[k * 3] = px[i * 4];
      col[k * 3 + 1] = px[i * 4 + 1];
      col[k * 3 + 2] = px[i * 4 + 2];
    }
    plot(ctx, hits, W, H, (i) => [80 + col[i * 3] * 0.7, 80 + col[i * 3 + 1] * 0.7, 80 + col[i * 3 + 2] * 0.7]);
    ctx.strokeStyle = "rgba(255,255,255,0.15)";
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, size * 0.475, 0, Math.PI * 2);
    ctx.moveTo(W / 2 - size / 2, H / 2);
    ctx.lineTo(W / 2 + size / 2, H / 2);
    ctx.moveTo(W / 2, 0);
    ctx.lineTo(W / 2, H);
    ctx.stroke();
    // 75 % colour targets and the skin-tone line.
    const targets: [string, number, number, number][] = [
      ["R", 0.75, 0, 0], ["Mg", 0.75, 0, 0.75], ["B", 0, 0, 0.75], ["Cy", 0, 0.75, 0.75], ["G", 0, 0.75, 0], ["Yl", 0.75, 0.75, 0],
    ];
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = "10px system-ui";
    for (const [label, r, g, b] of targets) {
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const x = W / 2 + ((b - y) / 1.8556) * size * 0.95;
      const yy = H / 2 - ((r - y) / 1.5748) * size * 0.95;
      ctx.strokeRect(x - 4, yy - 4, 8, 8);
      ctx.fillText(label, x + 6, yy + 4);
    }
    ctx.strokeStyle = "rgba(255,190,140,0.35)";
    ctx.beginPath();
    ctx.moveTo(W / 2, H / 2);
    const skin = (123 * Math.PI) / 180;
    ctx.lineTo(W / 2 + Math.cos(skin) * size * 0.5, H / 2 - Math.sin(skin) * size * 0.5);
    ctx.stroke();
    return;
  }

  // Histogram: overlaid R, G, B.
  const bins = [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) bins[c][px[i * 4 + c]]++;
  let max = 0;
  for (const b of bins) for (let i = 1; i < 255; i++) max = Math.max(max, b[i]);
  ctx.globalCompositeOperation = "lighter";
  const fills = ["rgba(255,70,70,0.55)", "rgba(70,230,90,0.55)", "rgba(80,130,255,0.55)"];
  bins.forEach((b, c) => {
    ctx.fillStyle = fills[c];
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i < 256; i++) ctx.lineTo((i / 255) * W, H - Math.min(1, b[i] / (max || 1)) * (H - 4));
    ctx.lineTo(W, H);
    ctx.fill();
  });
  ctx.globalCompositeOperation = "source-over";
}

/** Live scopes of the graded frame at the playhead. */
export function Scopes() {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [kind, setKind] = useState<ScopeKind>(() => {
    try {
      return (localStorage.getItem("videoedit.scope") as ScopeKind) || "waveform";
    } catch {
      return "waveform";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("videoedit.scope", kind);
    } catch {
      // Not remembered.
    }
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    player.setScopeListener((px, w, h) => draw(kind, ctx, px, w, h));
    return () => player.setScopeListener(null);
  }, [kind]);

  return (
    <section className="panel scopes">
      <div className="panel-head tabs-head">
        <div className="panel-tabs" role="tablist">
          {KINDS.map((k) => (
            <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "active" : ""} onClick={() => setKind(k)}>
              {t(`color.scope.${k}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="scope-stage">
        <canvas ref={canvasRef} width={W} height={H} />
      </div>
    </section>
  );
}
