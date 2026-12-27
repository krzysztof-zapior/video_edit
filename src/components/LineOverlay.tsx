import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { cmdAddLine } from "../lib/commands";
import { useEditor } from "../store/editor";

type P = [number, number];

/** `p` moved onto the nearest direction from `from` in steps of 15°. */
export function stepAngle(from: P, p: P): P {
  const step = Math.PI / 12;
  const a = Math.round(Math.atan2(p[1] - from[1], p[0] - from[0]) / step) * step;
  const d = Math.hypot(p[0] - from[0], p[1] - from[1]);
  return [from[0] + Math.cos(a) * d, from[1] + Math.sin(a) * d];
}

/**
 * Drawing a line or an arrow over the viewer: press at its start and drag to its end, or click
 * the start and then the end. Shift keeps it to steps of 15°; Esc cancels. (As in slideEdit.)
 */
export function LineOverlay({ kind, canvas, stage }: { kind: "line" | "arrow"; canvas: HTMLCanvasElement | null; stage: HTMLElement | null }) {
  const { t } = useTranslation();
  const settings = useEditor((s) => s.project.settings);
  const [from, setFrom] = useState<P | null>(null);
  const [to, setTo] = useState<P | null>(null);
  const [geom, setGeom] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const { width: W, height: H } = settings;

  useEffect(() => {
    if (!canvas) return;
    const fit = () => setGeom({ left: canvas.offsetLeft, top: canvas.offsetTop, width: canvas.offsetWidth, height: canvas.offsetHeight });
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [canvas]);

  const close = () => useEditor.getState().setDrawingLine(null);

  // Esc belongs to the drawing, and no other shortcut fires meanwhile.
  useEffect(() => {
    const wins = new Set<Window>([window, canvas?.ownerDocument.defaultView ?? window]);
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Escape") close();
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    wins.forEach((w) => w.addEventListener("keydown", key, true));
    return () => wins.forEach((w) => w.removeEventListener("keydown", key, true));
  }, [canvas]);

  const v = geom ? geom.width / W : 1;
  const toPoint = (e: { clientX: number; clientY: number }): P => {
    const r = ref.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / v - W / 2, (e.clientY - r.top) / v - H / 2];
  };
  const finish = (a: P, b: P) => {
    close();
    cmdAddLine(kind, a, b);
  };
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const p = toPoint(e);
    // The second click of click–click.
    if (from) return finish(from, e.shiftKey ? stepAngle(from, p) : p);
    setFrom(p);
    setTo(p);
    let end = p;
    const win = (e.currentTarget as Element).ownerDocument.defaultView ?? window;
    const move = (ev: PointerEvent) => {
      end = ev.shiftKey ? stepAngle(p, toPoint(ev)) : toPoint(ev);
      setTo(end);
    };
    const up = () => {
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointerup", up);
      // Dragged far enough: that was the whole line. Otherwise the start is set and the next click ends it.
      if (Math.hypot(end[0] - p[0], end[1] - p[1]) * v >= 8) finish(p, end);
    };
    win.addEventListener("pointermove", move);
    win.addEventListener("pointerup", up);
  };

  const scr = (p: P) => [(p[0] + W / 2) * v, (p[1] + H / 2) * v] as const;
  return (
    <>
      {geom &&
        stage &&
        createPortal(
          <svg
            ref={ref}
            className="area-draw"
            style={{ left: geom.left, top: geom.top, width: geom.width, height: geom.height }}
            onPointerDown={onDown}
            onPointerMove={(e) => from && e.buttons === 0 && setTo(e.shiftKey ? stepAngle(from, toPoint(e)) : toPoint(e))}
          >
            {from && to && <line className="line-draft" x1={scr(from)[0]} y1={scr(from)[1]} x2={scr(to)[0]} y2={scr(to)[1]} />}
            {from && <circle className="area-corner first" cx={scr(from)[0]} cy={scr(from)[1]} r={5} />}
            {from && to && <circle className="area-corner" cx={scr(to)[0]} cy={scr(to)[1]} r={4} />}
          </svg>,
          stage,
        )}
      <div className="sketch-bar" onPointerDown={(e) => e.stopPropagation()}>
        <span className="sketch-actions">
          <button className="btn small" onClick={close} title="Esc">
            {t("area.cancel")}
          </button>
        </span>
        <p className="sketch-hint">{t("lineDraw.hint")}</p>
      </div>
    </>
  );
}
