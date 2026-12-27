import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { cmdAddArea } from "../lib/commands";
import { useEditor } from "../store/editor";

type P = [number, number];

/**
 * Drawing a closed area over the viewer: click to place corners (Shift: straight in 45° steps), or press
 * and drag to draw freely. Enter, a double-click or a click on the first corner closes it; Backspace
 * removes the last corner; Esc cancels. "Smooth" rounds it through its corners. (As in slideEdit.)
 */
export function AreaOverlay({ canvas, stage }: { canvas: HTMLCanvasElement | null; stage: HTMLElement | null }) {
  const { t } = useTranslation();
  const settings = useEditor((s) => s.project.settings);
  const [pts, setPts] = useState<P[]>([]);
  const [hover, setHover] = useState<P | null>(null);
  const [smooth, setSmooth] = useState(false);
  const open = useEditor((s) => s.drawingOpen);
  const least = open ? 2 : 3;
  const [geom, setGeom] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const done = useRef(false);
  const { width: W, height: H } = settings;

  useEffect(() => {
    if (!canvas) return;
    const fit = () => setGeom({ left: canvas.offsetLeft, top: canvas.offsetTop, width: canvas.offsetWidth, height: canvas.offsetHeight });
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [canvas]);

  const close = () => {
    done.current = true;
    useEditor.getState().setDrawingArea(false);
  };
  const finish = (list: P[]) => {
    if (done.current) return;
    close();
    if (list.length >= least) cmdAddArea(list, smooth, open);
  };

  // Enter / Esc / Backspace belong to the drawing, and no other shortcut fires meanwhile.
  useEffect(() => {
    const wins = new Set<Window>([window, canvas?.ownerDocument.defaultView ?? window]);
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Escape") close();
      else if (e.key === "Enter") finish(pts);
      else if (e.key === "Backspace") setPts((p) => p.slice(0, -1));
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    wins.forEach((w) => w.addEventListener("keydown", key, true));
    return () => wins.forEach((w) => w.removeEventListener("keydown", key, true));
  });

  const v = geom ? geom.width / W : 1;
  const toPoint = (e: { clientX: number; clientY: number }): P => {
    const r = ref.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / v - W / 2, (e.clientY - r.top) / v - H / 2];
  };
  /** Shift keeps the side straight, in 45° steps from the last corner. */
  const constrain = (p: P, shift: boolean, last?: P): P => {
    if (!shift || !last) return p;
    const dx = p[0] - last[0];
    const dy = p[1] - last[1];
    const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const d = Math.hypot(dx, dy);
    return [last[0] + Math.cos(a) * d, last[1] + Math.sin(a) * d];
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const p = constrain(toPoint(e), e.shiftKey, pts[pts.length - 1]);
    // A click on the first corner closes the area.
    if (!open && pts.length >= 3 && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) * v < 10) return finish(pts);
    const base = [...pts, p];
    setPts(base);
    let free = false;
    let lastFree = p;
    const win = (e.currentTarget as Element).ownerDocument.defaultView ?? window;
    const move = (ev: PointerEvent) => {
      const q = toPoint(ev);
      // Dragging draws freely: a corner every few screen pixels.
      if (Math.hypot(q[0] - lastFree[0], q[1] - lastFree[1]) * v < 6) return;
      free = true;
      lastFree = q;
      base.push(q);
      setPts([...base]);
    };
    const up = () => {
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointerup", up);
      // A freehand stroke is a whole area: it closes as soon as the pen lifts.
      if (free && base.length >= least && pts.length === 0) finish(base);
    };
    win.addEventListener("pointermove", move);
    win.addEventListener("pointerup", up);
  };

  const scr = (p: P) => `${(p[0] + W / 2) * v},${(p[1] + H / 2) * v}`;
  const shown = hover && pts.length ? [...pts, hover] : pts;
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
            onPointerMove={(e) => setHover(constrain(toPoint(e), e.shiftKey, pts[pts.length - 1]))}
            onDoubleClick={(e) => {
              e.stopPropagation();
              finish(pts);
            }}
          >
            {shown.length > 1 && (open ? <polyline className="area-draft open" points={shown.map(scr).join(" ")} /> : <polygon className="area-draft" points={shown.map(scr).join(" ")} />)}
            {pts.map((p, i) => (
              <circle key={i} className={`area-corner ${i === 0 && pts.length >= 3 && !open ? "first" : ""}`} cx={(p[0] + W / 2) * v} cy={(p[1] + H / 2) * v} r={i === 0 ? 5 : 3} />
            ))}
          </svg>,
          stage,
        )}
      <div className="sketch-bar" onPointerDown={(e) => e.stopPropagation()}>
        <label className="toggle">
          <input type="checkbox" checked={smooth} onChange={(e) => setSmooth(e.target.checked)} />
          <span>{t("area.smooth")}</span>
        </label>
        <span className="sketch-actions">
          <button className="btn small" onClick={() => setPts((p) => p.slice(0, -1))} disabled={!pts.length} title="Backspace">
            {t("area.undo")}
          </button>
          <button className="btn small" onClick={close} title="Esc">
            {t("area.cancel")}
          </button>
          <button className="btn small primary" disabled={pts.length < least} onClick={() => finish(pts)} title="Enter">
            {t("area.done")}
          </button>
        </span>
        <p className="sketch-hint">{t(open ? "polyline.hint" : "area.hint")}</p>
      </div>
    </>
  );
}
