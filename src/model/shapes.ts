// Shape presets (frames, underline, highlighter, arrows, spotlights) and creation of shape clips.
import { uid } from "edit-shared/id";
import { clearRange, findTrack, makeRoom, type PlaceMode } from "edit-shared/model/ops";
import type { Clip, ShapeStyle, SketchBrush } from "edit-shared/model/project";
import type { Project } from "edit-shared/model/project";

export const SHAPE_PRESETS = ["area", "frame", "circle", "underline", "highlighter", "arrow", "arrowCurved", "spotlight", "spotlightCircle", "blurRegion", "pixelateRegion"] as const;
export type ShapePreset = (typeof SHAPE_PRESETS)[number];

export const DEFAULT_SHAPE_DURATION = 4;

/** Bright, thick and quick: annotations that read on a phone. Sizes follow the shorter frame edge. */
export function shapePreset(name: ShapePreset, unit: number): ShapeStyle {
  const base: ShapeStyle = {
    kind: "rect",
    width: unit * 0.6,
    height: unit * 0.35,
    color: "#ffd400",
    stroke: Math.round(unit * 0.009),
    fill: null,
    radius: Math.round(unit * 0.015),
    animIn: "draw",
    animOut: "fade",
    direction: "forward",
    animDuration: 0.6,
    stretch: true,
  };
  switch (name) {
    case "area":
      // Drawn by hand over the viewer; this outline is only the library's picture of it.
      return {
        ...base,
        kind: "area",
        color: "#ffd400",
        fill: "rgba(255, 212, 0, 0.25)",
        animDuration: 1,
        points: [-0.5, 0.1, -0.2, -0.5, 0.35, -0.35, 0.5, 0.25, 0.05, 0.5],
      };
    case "frame":
      return base;
    case "circle":
      return { ...base, kind: "ellipse", color: "#ff3b30", width: unit * 0.5, height: unit * 0.32 };
    case "underline":
      return { ...base, kind: "line", width: unit * 0.55, height: unit * 0.04, stroke: Math.round(unit * 0.011), cap: "round", animDuration: 0.5 };
    case "highlighter":
      return {
        ...base,
        kind: "line",
        color: "rgba(255, 225, 0, 0.42)",
        width: unit * 0.55,
        height: unit * 0.09,
        stroke: Math.round(unit * 0.07),
        cap: "butt",
        animDuration: 0.5,
      };
    case "arrow":
      return { ...base, kind: "arrow", color: "#ff3b30", width: unit * 0.4, height: unit * 0.1, stroke: Math.round(unit * 0.011), head: Math.round(unit * 0.045), cap: "round" };
    case "arrowCurved":
      return { ...shapePreset("arrow", unit), curve: 0.5, height: unit * 0.16 };
    case "spotlight":
      return { ...base, kind: "spotlight", window: "rect", dim: "rgba(0, 0, 0, 0.62)", feather: Math.round(unit * 0.012), stroke: 0, animIn: "fade", animDuration: 0.4, stretch: false };
    case "spotlightCircle":
      return { ...shapePreset("spotlight", unit), window: "ellipse", width: unit * 0.45, height: unit * 0.45 };
    case "blurRegion":
      // Sized for a face; covers what is under it on the lower tracks.
      return { ...base, kind: "censor", censor: "blur", window: "ellipse", width: unit * 0.3, height: unit * 0.38, stroke: 0, feather: Math.round(unit * 0.02), amount: Math.round(unit * 0.06), animIn: "none", animOut: "none", animDuration: 0.3, stretch: false };
    case "pixelateRegion":
      return { ...shapePreset("blurRegion", unit), censor: "pixelate", window: "rect", feather: 0, amount: Math.round(unit * 0.025) };
  }
}

/** Places a shape clip on a video track (see PlaceMode). Returns the new clip id. */
export function insertShape(p: Project, name: ShapePreset, label: string, trackId: string, start: number, mode: PlaceMode = "overwrite"): string | null {
  const track = findTrack(p, trackId);
  if (!track || track.kind !== "video" || track.locked) return null;
  const { width, height } = p.settings;
  const clip: Clip = {
    id: uid(),
    mediaId: "",
    trackId,
    start: Math.max(0, start),
    in: 0,
    out: DEFAULT_SHAPE_DURATION,
    name: label,
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    volume: 1,
    shape: shapePreset(name, Math.min(width, height)),
  };
  if (mode === "overwrite") clearRange(p, trackId, clip.start, clip.start + DEFAULT_SHAPE_DURATION, new Set());
  p.clips.push(clip);
  if (mode !== "overwrite") makeRoom(p, new Set([clip.id]), mode);
  return clip.id;
}

export interface SketchDraft {
  /** Strokes in project pixels (frame centred on 0,0), flat [x, y, t, pressure, …]. */
  strokes: number[][];
  brush: SketchBrush;
  color: string;
  stroke: number;
  /** Arrow head length (0 = none). */
  head: number;
  /** The strokes are a window: what is under them stays sharp, everything else is blurred. */
  focus?: boolean;
}

/** Places a freehand drawing as a shape clip; it draws itself back over the time it took to draw. Returns the clip id. */
export function insertSketch(p: Project, draft: SketchDraft, label: string, trackId: string, start: number, mode: PlaceMode = "overwrite"): string | null {
  const track = findTrack(p, trackId);
  if (!track || track.kind !== "video" || track.locked || !draft.strokes.length) return null;
  const box = boxSketch(draft.strokes);
  const drawTime = Math.min(20, Math.max(0.2, sketchLength(box.strokes)));
  // A focus window is there at once (fading in), unless it is set to draw itself.
  const len = draft.focus ? DEFAULT_SHAPE_DURATION : Math.max(DEFAULT_SHAPE_DURATION, Math.ceil(drawTime + 2));
  const focus = focusDefaults(Math.min(p.settings.width, p.settings.height));
  const clip: Clip = {
    id: uid(),
    mediaId: "",
    trackId,
    start: Math.max(0, start),
    in: 0,
    out: len,
    name: label,
    transform: { x: box.x, y: box.y, scale: 1, rotation: 0, opacity: 1 },
    volume: 1,
    shape: {
      kind: "sketch",
      width: box.width,
      height: box.height,
      color: draft.color,
      stroke: draft.stroke,
      fill: null,
      radius: 0,
      head: draft.head || undefined,
      strokes: box.strokes,
      brush: draft.brush,
      smoothing: 0.5,
      timing: "drawn",
      animIn: "draw",
      animOut: "fade",
      direction: "forward",
      animDuration: Math.round(drawTime * 100) / 100,
      outDuration: 0.4,
      ...(draft.focus ? { kind: "focus", brush: undefined, amount: focus.amount, feather: focus.feather, dim: "rgba(0, 0, 0, 0)", animIn: "fade", animDuration: 0.4 } : {}),
    },
  };
  if (mode === "overwrite") clearRange(p, trackId, clip.start, clip.start + len, new Set());
  p.clips.push(clip);
  if (mode !== "overwrite") makeRoom(p, new Set([clip.id]), mode);
  return clip.id;
}

export { boxSketch, focusDefaults, sketchBrushDefaults, sketchLength } from "edit-shared/model/sketch";
import { boxSketch, focusDefaults, sketchLength } from "edit-shared/model/sketch";

/** Places a line or an arrow running from `a` to `b` (project pixels from the frame centre) as a shape clip. Returns its id. */
export function insertLine(p: Project, kind: "line" | "arrow", a: [number, number], b: [number, number], label: string, trackId: string, start: number): string | null {
  const track = findTrack(p, trackId);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!track || track.kind !== "video" || track.locked || length < 4) return null;
  const { width: W, height: H } = p.settings;
  const clip: Clip = {
    id: uid(),
    mediaId: "",
    trackId,
    start: Math.max(0, start),
    in: 0,
    out: DEFAULT_SHAPE_DURATION,
    name: label,
    transform: { x: Math.round((a[0] + b[0]) / 2), y: Math.round((a[1] + b[1]) / 2), scale: 1, rotation: Math.round(((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) * 10) / 10, opacity: 1 },
    volume: 1,
    shape: { ...shapePreset("arrow", Math.min(W, H)), kind, width: Math.round(length) },
  };
  clearRange(p, trackId, clip.start, clip.start + DEFAULT_SHAPE_DURATION, new Set());
  p.clips.push(clip);
  return clip.id;
}

/** Places a closed area drawn over the viewer (corners in project pixels from the frame centre) as a shape clip. Returns its id. */
export function insertArea(p: Project, points: [number, number][], smooth: boolean, label: string, trackId: string, start: number, open = false): string | null {
  const track = findTrack(p, trackId);
  if (!track || track.kind !== "video" || track.locked || points.length < (open ? 2 : 3)) return null;
  const xs = points.map((q) => q[0]);
  const ys = points.map((q) => q[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const width = Math.max(8, Math.max(...xs) - x0);
  const height = Math.max(8, Math.max(...ys) - y0);
  const cx = x0 + width / 2;
  const cy = y0 + height / 2;
  const r = (v: number) => Math.round(v * 1e4) / 1e4;
  const { width: W, height: H } = p.settings;
  const clip: Clip = {
    id: uid(),
    mediaId: "",
    trackId,
    start: Math.max(0, start),
    in: 0,
    out: DEFAULT_SHAPE_DURATION,
    name: label,
    transform: { x: Math.round(cx), y: Math.round(cy), scale: 1, rotation: 0, opacity: 1 },
    volume: 1,
    shape: {
      ...shapePreset("area", Math.min(W, H)),
      width: Math.round(width),
      height: Math.round(height),
      smooth,
      // Left open it is a polyline: a line through the corners, nothing inside.
      ...(open ? { open: true, fill: null } : {}),
      points: points.flatMap(([x, y]) => [r((x - cx) / width), r((y - cy) / height)]),
    },
  };
  clearRange(p, trackId, clip.start, clip.start + DEFAULT_SHAPE_DURATION, new Set());
  p.clips.push(clip);
  return clip.id;
}
