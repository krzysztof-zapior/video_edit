import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { baseFit, isActiveAt } from "edit-shared/engine/compositor";
import { shapePad, shapeSize } from "edit-shared/engine/shapes";
import { textSize } from "edit-shared/engine/text";
import { animatedValue, resolveTransform, setAnimatedValue } from "edit-shared/model/animation";
import { findClip, findMedia, findTrack } from "edit-shared/model/ops";
import { isGenerated } from "edit-shared/model/time";
import { useEditor } from "../store/editor";
import { stepAngle } from "./LineOverlay";

interface Geometry {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Height of the viewer area the overlay may draw in. */
  stage: number;
}

const st = useEditor.getState;

const HANDLES: { name: string; x: -1 | 0 | 1; y: -1 | 0 | 1 }[] = [
  { name: "nw", x: -1, y: -1 },
  { name: "n", x: 0, y: -1 },
  { name: "ne", x: 1, y: -1 },
  { name: "e", x: 1, y: 0 },
  { name: "se", x: 1, y: 1 },
  { name: "s", x: 0, y: 1 },
  { name: "sw", x: -1, y: 1 },
  { name: "w", x: -1, y: 0 },
];

/**
 * Bounding box of the selected video clip drawn over the viewer canvas: drag
 * inside to move, drag a corner to scale, a side to change one dimension, the knob above it to rotate.
 * Edits respect keyframes.
 */
export function TransformOverlay({ canvas }: { canvas: HTMLCanvasElement | null }) {
  const { t } = useTranslation();
  const [geom, setGeom] = useState<Geometry | null>(null);
  const playing = useEditor((s) => s.playing);
  const playhead = useEditor((s) => s.playhead);
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);

  useEffect(() => {
    if (!canvas) return;
    const update = () =>
      setGeom({
        left: canvas.offsetLeft,
        top: canvas.offsetTop,
        width: canvas.offsetWidth,
        height: canvas.offsetHeight,
        stage: (canvas.offsetParent as HTMLElement | null)?.clientHeight ?? canvas.offsetHeight,
      });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [canvas]);

  if (playing || !geom || !geom.width) return null;
  const clip = [...selection]
    .reverse()
    .map((id) => findClip(project, id))
    .find((c) => c && !c.disabled && findTrack(project, c.trackId)?.kind === "video" && isActiveAt(c, playhead));
  if (!clip) return null;
  const media = findMedia(project, clip.mediaId);
  // Titles size themselves; media is fitted to the frame.
  const natural = clip.shape
    ? clip.shape.kind === "spotlight"
      ? { width: clip.shape.width, height: clip.shape.height }
      : shapeSize(clip.shape)
    : clip.text
      ? textSize(clip.text)
      : media
        ? { width: media.width, height: media.height }
        : null;
  if (!natural || !natural.width || !natural.height) return null;

  const { width: W, height: H, fps } = project.settings;
  const k = geom.width / W;
  const tr = resolveTransform(clip, playhead, project.settings, clip.text ? natural.height : 0);
  const fit = isGenerated(clip) ? 1 : baseFit(natural.width, natural.height, W, H, clip.transform.fit);
  const s = fit * tr.scale * k;
  const bw = natural.width * s;
  const bh = natural.height * s;
  const cx = geom.left + geom.width / 2 + tr.x * k;
  const cy = geom.top + geom.height / 2 + tr.y * k;

  // The rotation knob sits above the box, or below or just inside it when the viewer edge is in the way.
  const KNOB = 32;
  const knob = cy - bh / 2 - KNOB >= 0 ? "above" : cy + bh / 2 + KNOB <= geom.stage ? "below" : "inside";

  const update = (fn: (c: NonNullable<typeof clip>) => void) =>
    st().editTransient((p) => {
      const c = findClip(p, clip.id);
      if (c) fn(c);
    });

  const drag = (e: React.PointerEvent, onMove: (ev: PointerEvent) => void) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    st().beginGesture();
    // The viewer may be in its own window: follow the pointer there.
    const win = (e.currentTarget as Element).ownerDocument.defaultView ?? window;
    const up = () => {
      win.removeEventListener("pointermove", onMove);
      win.removeEventListener("pointerup", up);
      st().endGesture();
    };
    win.addEventListener("pointermove", onMove);
    win.addEventListener("pointerup", up);
  };

  const onMoveStart = (e: React.PointerEvent) => {
    const x0 = animatedValue(clip, "x", playhead);
    const y0 = animatedValue(clip, "y", playhead);
    drag(e, (ev) => {
      let dx = (ev.clientX - e.clientX) / k;
      let dy = (ev.clientY - e.clientY) / k;
      // Shift constrains to the dominant axis.
      if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      update((c) => {
        setAnimatedValue(c, "x", Math.round(x0 + dx), playhead, fps);
        setAnimatedValue(c, "y", Math.round(y0 + dy), playhead, fps);
      });
    });
  };

  /**
   * Corner handles keep the proportions: titles and media scale, shapes resize their box
   * (Shift frees a shape's corner). Side handles change one dimension and keep the opposite
   * side in place: a title's wrap width or box height, a shape's width or height.
   */
  const onHandleStart = (e: React.PointerEvent, hx: -1 | 0 | 1, hy: -1 | 0 | 1) => {
    const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const ccx = rect.left + rect.width / 2;
    const ccy = rect.top + rect.height / 2;
    const rot = (tr.rotation * Math.PI) / 180;
    const sc = Math.max(0.01, tr.scale);
    /** The pointer in the box's own frame, project pixels from its centre. */
    const local = (ev: PointerEvent): [number, number] => {
      const dx = (ev.clientX - ccx) / k;
      const dy = (ev.clientY - ccy) / k;
      return [dx * Math.cos(rot) + dy * Math.sin(rot), -dx * Math.sin(rot) + dy * Math.cos(rot)];
    };
    const x0 = animatedValue(clip, "x", playhead);
    const y0 = animatedValue(clip, "y", playhead);
    /** Moves the centre by (cx, cy) in the box's frame from where it started. */
    const centre = (c: NonNullable<typeof clip>, cx: number, cy: number) => {
      setAnimatedValue(c, "x", Math.round(x0 + cx * Math.cos(rot) - cy * Math.sin(rot)), playhead, fps);
      setAnimatedValue(c, "y", Math.round(y0 + cx * Math.sin(rot) + cy * Math.cos(rot)), playhead, fps);
    };
    // Box size on screen in project pixels, and where the side opposite the handle is.
    const w0 = natural.width * sc;
    const h0 = natural.height * sc;
    const ax = (-hx * w0) / 2;
    const ay = (-hy * h0) / 2;
    const corner = hx !== 0 && hy !== 0;

    if (clip.shape) {
      const sh = clip.shape;
      const pad = sh.kind === "spotlight" ? 0 : shapePad(sh);
      const ratio = sh.width / Math.max(1, sh.height);
      drag(e, (ev) => {
        const [lx, ly] = local(ev);
        update((c) => {
          if (!c.shape) return;
          if (corner) {
            // Symmetric about the centre, like scaling.
            let w = Math.max(8, Math.round((Math.abs(lx) * 2) / sc - pad * 2));
            let h = Math.max(8, Math.round((Math.abs(ly) * 2) / sc - pad * 2));
            if (!ev.shiftKey) {
              // One factor from the projection on the box's diagonal.
              const f = Math.max(0.02, (Math.abs(lx) * w0 + Math.abs(ly) * h0) / ((w0 * w0 + h0 * h0) / 2));
              w = Math.max(8, Math.round((natural.width * f) - pad * 2));
              h = Math.max(8, Math.round(w / ratio));
            }
            c.shape.width = w;
            c.shape.height = h;
            return;
          }
          if (hx) {
            const vis = Math.max(8 * sc, hx * (lx - ax));
            c.shape.width = Math.max(8, Math.round(vis / sc - pad * 2));
            centre(c, ax + (hx * (c.shape.width + pad * 2) * sc) / 2, 0);
          } else {
            const vis = Math.max(8 * sc, hy * (ly - ay));
            c.shape.height = Math.max(8, Math.round(vis / sc - pad * 2));
            centre(c, 0, ay + (hy * (c.shape.height + pad * 2) * sc) / 2);
          }
        });
      });
      return;
    }

    if (clip.text && !corner) {
      const text0 = clip.text;
      const pad = textSize(text0).pad;
      drag(e, (ev) => {
        const [lx, ly] = local(ev);
        update((c) => {
          if (!c.text) return;
          if (hx) {
            // The wrap width; the box then fits the longest line, so the side follows the text.
            const vis = Math.max(20 * sc, hx * (lx - ax));
            c.text.wrap = Math.max(20, Math.round(vis / sc - pad * 2));
            centre(c, ax + (hx * textSize(c.text).width * sc) / 2, 0);
          } else {
            // The box height (the text stays centred in it); never less than the text needs.
            const vis = Math.max(1, hy * (ly - ay));
            c.text.boxHeight = Math.max(1, Math.round(vis / sc - pad * 2));
            // Smaller than the text: the box just fits the text again.
            if (textSize(c.text).height > vis / sc + 1) c.text.boxHeight = null;
            centre(c, 0, ay + (hy * textSize(c.text).height * sc) / 2);
          }
        });
      });
      return;
    }

    const d0 = Math.hypot(e.clientX - ccx, e.clientY - ccy) || 1;
    const s0 = animatedValue(clip, "scale", playhead);
    drag(e, (ev) => {
      const f = Math.hypot(ev.clientX - ccx, ev.clientY - ccy) / d0;
      update((c) => setAnimatedValue(c, "scale", Math.max(0.01, Math.round(s0 * f * 1000) / 1000), playhead, fps));
    });
  };

  /** A line or arrow is also moved by its two ends: the other end stays where it is. */
  const lineShape = clip.shape && (clip.shape.kind === "line" || clip.shape.kind === "arrow") ? clip.shape : null;
  const onLineEnd = (e: React.PointerEvent, end: 0 | 1) => {
    if (!lineShape || !canvas) return;
    const rad = (tr.rotation * Math.PI) / 180;
    const half = (lineShape.width / 2) * tr.scale * (lineShape.flipX ? -1 : 1);
    const a0: [number, number] = [tr.x - Math.cos(rad) * half, tr.y - Math.sin(rad) * half];
    const b0: [number, number] = [tr.x + Math.cos(rad) * half, tr.y + Math.sin(rad) * half];
    const fixed = end === 0 ? b0 : a0;
    drag(e, (ev) => {
      const r = canvas.getBoundingClientRect();
      let p: [number, number] = [(ev.clientX - r.left) / k - W / 2, (ev.clientY - r.top) / k - H / 2];
      if (ev.shiftKey) p = stepAngle(fixed, p);
      const a = end === 0 ? p : fixed;
      const b = end === 0 ? fixed : p;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 4) return;
      // A mirrored line runs right to left in its own frame: its angle is the other way round.
      const deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + (lineShape.flipX ? 180 : 0);
      update((c) => {
        if (!c.shape) return;
        c.shape.width = Math.max(4, Math.round(length / Math.max(0.01, tr.scale)));
        setAnimatedValue(c, "x", Math.round((a[0] + b[0]) / 2), playhead, fps);
        setAnimatedValue(c, "y", Math.round((a[1] + b[1]) / 2), playhead, fps);
        setAnimatedValue(c, "rotation", Math.round(((((deg % 360) + 540) % 360) - 180) * 10) / 10, playhead, fps);
      });
    });
  };

  const onRotateStart = (e: React.PointerEvent) => {
    const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const ccx = rect.left + rect.width / 2;
    const ccy = rect.top + rect.height / 2;
    const angle = (ev: { clientX: number; clientY: number }) => (Math.atan2(ev.clientY - ccy, ev.clientX - ccx) * 180) / Math.PI;
    const r0 = animatedValue(clip, "rotation", playhead);
    let prev = angle(e);
    let turned = 0;
    drag(e, (ev) => {
      // Unwrapped, so dragging round and round keeps adding turns.
      const a = angle(ev);
      turned += ((a - prev + 540) % 360) - 180;
      prev = a;
      const v = r0 + turned;
      // Shift: 15° steps.
      const r = ev.shiftKey ? Math.round(v / 15) * 15 : Math.round(v * 10) / 10;
      update((c) => setAnimatedValue(c, "rotation", r, playhead, fps));
    });
  };

  // Side handles for titles and shapes (a line or arrow has its end handles instead).
  const sides = (!!clip.text && !clip.text.roll) || (!!clip.shape && !lineShape);

  return (
    <div
      className="transform-box"
      style={{
        left: cx - bw / 2,
        top: cy - bh / 2,
        width: bw,
        height: bh,
        transform: tr.rotation ? `rotate(${tr.rotation}deg)` : undefined,
      }}
      onPointerDown={onMoveStart}
      title={t("viewer.transformHint")}
    >
      {HANDLES.filter((h) => sides || (h.x && h.y)).map((h) => (
        <div key={h.name} className={`transform-handle ${h.name}`} onPointerDown={(e) => onHandleStart(e, h.x, h.y)} />
      ))}
      <div
        className={`transform-rotate ${knob}`}
        onPointerDown={onRotateStart}
        onDoubleClick={(e) => {
          e.stopPropagation();
          st().edit((p) => {
            const c = findClip(p, clip.id);
            if (c) setAnimatedValue(c, "rotation", 0, playhead, fps);
          });
        }}
        title={t("viewer.rotateHint", { deg: Math.round(tr.rotation * 10) / 10 })}
      />
      {lineShape &&
        ([0, 1] as const).map((end) => {
          // The ends sit inside the box's margin, on its middle line; a mirrored line starts on the right.
          const inset = shapePad(lineShape) * s;
          const left = (end === 0) !== !!lineShape.flipX;
          return (
            <div
              key={end}
              className={`line-end-handle ${end ? "tip" : ""}`}
              style={{ left: left ? inset : bw - inset, top: bh / 2 }}
              onPointerDown={(e) => onLineEnd(e, end)}
              title={t("lineDraw.endHint")}
            />
          );
        })}
      <div className="transform-center" />
    </div>
  );
}
