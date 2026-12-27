import { describe, expect, it } from "vitest";
import { boxSketch, insertSketch, sketchLength } from "../model/shapes";
import type { Project, ShapeStyle } from "edit-shared/model/project";
import { focusAlpha, prepareSketch, shortened, sketchProgress, smooth } from "edit-shared/engine/sketch";

// Two strokes in project pixels: a fast one along the top, then (after a pause) a slow one down the side.
const RAW = [
  [-100, -50, 0, 0, 0, -50, 0.1, 0, 100, -50, 0.2, 0],
  [100, -50, 1.2, 0, 100, 0, 1.6, 0, 100, 50, 2.0, 0],
];

function sketch(over: Partial<ShapeStyle> = {}): ShapeStyle {
  const box = boxSketch(RAW);
  return {
    kind: "sketch",
    width: box.width,
    height: box.height,
    color: "#ff0000",
    stroke: 10,
    fill: null,
    radius: 0,
    strokes: box.strokes,
    brush: "pen",
    smoothing: 0,
    timing: "drawn",
    animIn: "draw",
    animOut: "fade",
    direction: "forward",
    animDuration: 2,
    outDuration: 0.5,
    ...over,
  };
}

describe("freehand drawing", () => {
  it("boxes the strokes and keeps them as fractions of the box", () => {
    const box = boxSketch(RAW);
    expect(box).toMatchObject({ x: 0, y: 0, width: 200, height: 100 });
    expect(box.strokes[0].slice(0, 4)).toEqual([-0.5, -0.5, 0, 0]);
    expect(sketchLength(box.strokes)).toBe(2);
    // Resizing the box stretches the drawing.
    const pts = prepareSketch(sketch({ width: 400 }));
    expect(pts[0][0].x).toBe(-200);
    expect(pts[1][2]).toMatchObject({ x: 200, y: 50 });
  });

  it("plays back as drawn, pauses included, or evenly along the length", () => {
    const drawn = prepareSketch(sketch());
    // The first stroke took a tenth of the time; the second starts after the pause.
    expect(drawn[0][2].u).toBeCloseTo(0.1);
    expect(drawn[1][0].u).toBeCloseTo(0.6);
    const even = prepareSketch(sketch({ timing: "even" }));
    // 200 px across, then 100 px down: the first stroke is two thirds of the length.
    expect(even[0][2].u).toBeCloseTo(2 / 3);
    expect(even[1][0].u).toBeCloseTo(2 / 3);
    expect(even[1][2].u).toBe(1);
  });

  it("draws over the drawing time at the recorded pace, then fades out", () => {
    const s = sketch();
    expect(sketchProgress(s, 0, 5).b).toBe(0);
    expect(sketchProgress(s, 1, 5).b).toBeCloseTo(0.5); // linear: the timing is the hand's
    expect(sketchProgress(s, 3, 5)).toMatchObject({ a: 0, b: 1, alpha: 1, animating: false });
    expect(sketchProgress(s, 4.75, 5).alpha).toBeCloseTo(0.5);
    // A longer drawing time plays it slower.
    expect(sketchProgress({ ...s, animDuration: 4 }, 1, 6).b).toBeCloseTo(0.25);
    // Erasing takes it away from where it began.
    expect(sketchProgress({ ...s, animOut: "erase" }, 5, 5).a).toBe(1);
  });

  it("stops the line inside an arrow head, keeping at least half of it", () => {
    const pts = [0, 50, 100].map((x, i) => ({ x, y: 0, u: i / 2, w: 1 }));
    const cut = shortened(pts, 30);
    expect(cut[cut.length - 1]).toMatchObject({ x: 70, u: 0.7 });
    expect(shortened(pts, 500).at(-1)!.x).toBe(50);
    expect(shortened(pts, 0)).toBe(pts);
  });

  it("smooths jitter but keeps the ends", () => {
    const zig: number[] = [];
    for (let i = 0; i <= 20; i++) zig.push(i * 10, i % 2 ? 5 : -5, i / 20, 0);
    const out = smooth(zig, 1);
    const ys = [];
    for (let i = 0; i < out.length; i += 4) ys.push(out[i + 1]);
    expect(out.slice(0, 4)).toEqual(zig.slice(0, 4));
    expect(out.slice(-4)).toEqual(zig.slice(-4));
    expect(Math.max(...ys.slice(3, -3).map(Math.abs))).toBeLessThan(2);
    expect(smooth(zig, 0)).toBe(zig);
  });

  it("becomes a clip that lasts for the drawing and a moment more", () => {
    const p = { clips: [], tracks: [{ id: "v2", kind: "video", locked: false }], media: [], settings: { width: 1080, height: 1920, fps: 30 } } as unknown as Project;
    const id = insertSketch(p, { strokes: RAW, brush: "marker", color: "#ff0", stroke: 40, head: 0 }, "Drawing", "v2", 3)!;
    const c = p.clips.find((x) => x.id === id)!;
    expect(c).toMatchObject({ start: 3, in: 0, out: 4, transform: { x: 0, y: 0 } });
    expect(c.shape).toMatchObject({ kind: "sketch", brush: "marker", timing: "drawn", animDuration: 2, width: 200 });
  });

  it("becomes a focus window that fades in whole, or blurs quickly and draws at the hand's pace", () => {
    const p = { clips: [], tracks: [{ id: "v2", kind: "video", locked: false }], media: [], settings: { width: 1080, height: 1920, fps: 30 } } as unknown as Project;
    const id = insertSketch(p, { strokes: RAW, brush: "pen", color: "#ff0", stroke: 76, head: 0, focus: true }, "Focus", "v2", 0)!;
    const s = p.clips.find((x) => x.id === id)!.shape!;
    expect(s).toMatchObject({ kind: "focus", stroke: 76, animIn: "fade", animDuration: 0.4 });
    expect(s.amount).toBeGreaterThan(0);
    expect(focusAlpha(s, 0, 4)).toBe(0);
    expect(focusAlpha(s, 2, 4)).toBe(1);
    expect(focusAlpha(s, 4, 4)).toBeCloseTo(0);
    const drawn = { ...s, animIn: "draw" as const, animDuration: 2 };
    expect(focusAlpha(drawn, 0.5, 4)).toBe(1);
    expect(sketchProgress(drawn, 0.5, 4).b).toBeCloseTo(0.25);
  });
});
