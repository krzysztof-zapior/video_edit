import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { forgetShape, renderShape } from "edit-shared/engine/shapes";
import { MAX_STROKE_GAP } from "edit-shared/engine/sketch";
import { cmdAddSketch } from "../lib/commands";
import { boxSketch, focusDefaults, sketchBrushDefaults } from "../model/shapes";
import type { ShapeStyle } from "edit-shared/model/project";
import { useEditor, type SketchTool } from "../store/editor";
import { NumberField } from "./NumberField";
import { ColorField, Toggle } from "./TextInspector";

const TOOLS: SketchTool[] = ["pen", "pencil", "marker", "focus"];
/** A focus window while it is being drawn: a light veil over what will stay sharp. */
const FOCUS_DRAFT = "rgba(120, 200, 255, 0.35)";
const toolDefaults = (tool: SketchTool, unit: number) => (tool === "focus" ? { color: FOCUS_DRAFT, stroke: focusDefaults(unit).stroke } : sketchBrushDefaults(tool, unit));
const STORE_KEY = "videoedit.sketch";
const DRAFT_ID = "__sketch-draft";

interface Look {
  brush: SketchTool;
  arrow: boolean;
  /** Colour and line width remembered per brush. */
  per: Partial<Record<SketchTool, { color: string; stroke: number }>>;
}

function loadLook(): Look {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null");
    if (v && TOOLS.includes(v.brush)) return { brush: v.brush, arrow: !!v.arrow, per: v.per ?? {} };
  } catch {
    // Remembering the brush is a convenience only.
  }
  return { brush: "pen", arrow: false, per: {} };
}

function saveLook(l: Look) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(l));
  } catch {
    // As above.
  }
}

const isField = (el: EventTarget | null) => el instanceof Element && (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA");

/**
 * Freehand drawing over the viewer canvas: strokes are recorded with their timing (so the
 * drawing can play back the way it was drawn) and become a shape clip on Enter.
 */
export function SketchOverlay({ canvas, stage }: { canvas: HTMLCanvasElement | null; stage: HTMLElement | null }) {
  const { t } = useTranslation();
  const settings = useEditor((s) => s.project.settings);
  const setSketching = useEditor((s) => s.setSketching);
  const unit = Math.min(settings.width, settings.height);
  const asked = useEditor((s) => s.sketchTool);
  const [look, setLook] = useState(() => ({ ...loadLook(), ...(asked ? { brush: asked } : {}) }));
  const brush = look.per[look.brush] ?? toolDefaults(look.brush, unit);
  const focus = look.brush === "focus";
  const head = look.arrow && !focus ? Math.round(Math.max(unit * 0.04, brush.stroke * 2.5)) : 0;
  const [geom, setGeom] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [count, setCount] = useState(0);
  const preview = useRef<HTMLCanvasElement>(null);
  // Strokes in project pixels (frame centred on 0,0) with seconds since the first touch.
  const rec = useRef({ strokes: [] as number[][], t0: -1, lastUp: 0, skipped: 0, drawing: false });

  const update = (patch: Partial<Look>, per?: { color?: string; stroke?: number }) => {
    const next = { ...look, ...patch };
    if (per) next.per = { ...next.per, [next.brush]: { ...(next.per[next.brush] ?? toolDefaults(next.brush, unit)), ...per } };
    setLook(next);
    saveLook(next);
  };

  // Picked in the library while already drawing.
  useEffect(() => {
    if (asked) setLook((l) => ({ ...l, brush: asked }));
  }, [asked]);

  useEffect(() => {
    if (!canvas) return;
    const fit = () => setGeom({ left: canvas.offsetLeft, top: canvas.offsetTop, width: canvas.offsetWidth, height: canvas.offsetHeight });
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [canvas]);

  /** The strokes as a drawing in the current look, fully shown. */
  const draftStyle = (): { style: ShapeStyle; x: number; y: number } | null => {
    const { strokes } = rec.current;
    if (!strokes.length) return null;
    const box = boxSketch(strokes);
    return {
      x: box.x,
      y: box.y,
      style: {
        kind: "sketch",
        width: box.width,
        height: box.height,
        color: brush.color,
        stroke: brush.stroke,
        fill: null,
        radius: 0,
        head: head || undefined,
        strokes: box.strokes,
        brush: look.brush === "focus" ? "pen" : look.brush,
        smoothing: 0.5,
        animIn: "none",
        animOut: "none",
        direction: "forward",
        animDuration: 1,
      },
    };
  };

  const frame = useRef(0);
  const redraw = () => {
    // The viewer may be in its own window: pace and scale by that one.
    const win = canvas?.ownerDocument.defaultView ?? window;
    win.cancelAnimationFrame(frame.current);
    frame.current = win.requestAnimationFrame(() => {
      const c = preview.current;
      if (!c || !geom) return;
      const dpr = win.devicePixelRatio || 1;
      c.width = Math.round(geom.width * dpr);
      c.height = Math.round(geom.height * dpr);
      const ctx = c.getContext("2d")!;
      ctx.clearRect(0, 0, c.width, c.height);
      const d = draftStyle();
      if (!d) return;
      const k = (geom.width / settings.width) * dpr;
      const f = renderShape(DRAFT_ID, d.style, 0, 10, k);
      const cx = (settings.width / 2 + d.x) * k;
      const cy = (settings.height / 2 + d.y) * k;
      ctx.drawImage(f.canvas, cx - (f.width * k) / 2, cy - (f.height * k) / 2, f.width * k, f.height * k);
    });
  };
  // The look changed or the viewer resized: show the strokes in it.
  useEffect(redraw, [look, geom]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = () => {
    const { strokes } = rec.current;
    setSketching(false);
    if (strokes.length) cmdAddSketch({ strokes, brush: look.brush === "focus" ? "pen" : look.brush, color: brush.color, stroke: brush.stroke, head, focus });
  };
  const cancel = () => setSketching(false);
  const undo = () => {
    rec.current.strokes.pop();
    setCount(rec.current.strokes.length);
    redraw();
  };
  const clear = () => {
    rec.current = { strokes: [], t0: -1, lastUp: 0, skipped: 0, drawing: false };
    setCount(0);
    redraw();
  };

  // While drawing, Enter / Esc / Ctrl+Z belong to it and no other shortcut fires (Space would play).
  const actions = useRef({ finish, cancel, undo });
  actions.current = { finish, cancel, undo };
  useEffect(() => {
    const wins = new Set<Window>([window, canvas?.ownerDocument.defaultView ?? window]);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") actions.current.finish();
      else if (e.key === "Escape") actions.current.cancel();
      else if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") actions.current.undo();
      else if (isField(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    wins.forEach((w) => w.addEventListener("keydown", onKey, true));
    return () => {
      wins.forEach((w) => w.removeEventListener("keydown", onKey, true));
      forgetShape(DRAFT_ID);
    };
  }, [canvas]);

  const toProject = (e: { clientX: number; clientY: number }, el: Element) => {
    const r = el.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width - 0.5) * settings.width, ((e.clientY - r.top) / r.height - 0.5) * settings.height];
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = rec.current;
    const now = e.timeStamp / 1000;
    if (r.t0 < 0) r.t0 = now;
    // A long pause before the next stroke plays back short.
    else r.skipped += Math.max(0, now - r.lastUp - MAX_STROKE_GAP);
    r.drawing = true;
    const [x, y] = toProject(e, e.currentTarget);
    r.strokes.push([x, y, now - r.t0 - r.skipped, e.pointerType === "pen" ? e.pressure : 0]);
    setCount(r.strokes.length);
    redraw();
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = rec.current;
    if (!r.drawing) return;
    const run = r.strokes[r.strokes.length - 1];
    const minStep = settings.width / (geom?.width || settings.width); // about one screen pixel
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const [x, y] = toProject(ev, e.currentTarget);
      const n = run.length;
      if (Math.hypot(x - run[n - 4], y - run[n - 3]) < minStep) continue;
      run.push(x, y, Math.max(run[n - 2], ev.timeStamp / 1000 - r.t0 - r.skipped), ev.pointerType === "pen" ? ev.pressure : 0);
    }
    redraw();
  };

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = rec.current;
    if (!r.drawing) return;
    r.drawing = false;
    r.lastUp = e.timeStamp / 1000;
  };

  return (
    <>
      {geom &&
        stage &&
        createPortal(
        <canvas
          ref={preview}
          className="sketch-surface"
          style={{ left: geom.left, top: geom.top, width: geom.width, height: geom.height }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />,
          stage,
        )}
      <div className="sketch-bar" onPointerDown={(e) => e.stopPropagation()}>
        <div className="view-switch" role="group" aria-label={t("sketch.brush")}>
          {TOOLS.map((b) => (
            <button key={b} className={look.brush === b ? "active" : ""} onClick={() => update({ brush: b })} title={t(`sketch.brushes.${b}Hint`)}>
              {t(`sketch.brushes.${b}`)}
            </button>
          ))}
        </div>
        {!focus && <ColorField label={t("shapes.color")} value={brush.color} onChange={(color) => update({}, { color })} />}
        <NumberField label={t("shapes.stroke")} value={brush.stroke} onChange={(stroke) => update({}, { stroke })} unit="px" step={0.5} min={1} max={400} decimals={0} />
        {!focus && <Toggle label={t("sketch.arrow")} on={look.arrow} onChange={(arrow) => update({ arrow })} />}
        <span className="sketch-actions">
          <button className="btn small" onClick={undo} disabled={!count} title="Ctrl+Z">
            {t("sketch.undo")}
          </button>
          <button className="btn small" onClick={clear} disabled={!count}>
            {t("sketch.clear")}
          </button>
          <button className="btn small" onClick={cancel} title="Esc">
            {t("sketch.cancel")}
          </button>
          <button className="btn small primary" onClick={finish} title="Enter">
            {t("sketch.done")}
          </button>
        </span>
        <p className="sketch-hint">{t(count ? "sketch.hintMore" : focus ? "sketch.hintFocus" : "sketch.hint")}</p>
      </div>
    </>
  );
}
