import { describe, expect, it } from "vitest";
import { shapePreset } from "../model/shapes";
import { areaPoints, outline, partOf, shapeProgress } from "edit-shared/engine/shapes";
import { insertArea } from "../model/shapes";
import type { Project } from "edit-shared/model/project";

const len = (pts: [number, number][]) => pts.slice(1).reduce((d, p, i) => d + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

describe("shape drawing", () => {
  it("takes any stretch of an outline by length, wrapping round closed ones", () => {
    const line = outline({ ...shapePreset("underline", 1000), width: 100 });
    const half = partOf(line.pts, false, 0, 0.5);
    expect(len(half)).toBeCloseTo(50, 3);
    expect(half[0][0]).toBeCloseTo(-50);
    expect(half[half.length - 1][0]).toBeCloseTo(0);
    const box = outline({ ...shapePreset("frame", 1000), width: 100, height: 100, radius: 0 });
    // A quarter either side of the start (top middle) across the wrap: half the perimeter.
    expect(len(partOf(box.pts, true, -0.25, 0.25))).toBeCloseTo(200, 3);
  });

  it("draws on along the path, then erases, in the chosen direction", () => {
    const s = { ...shapePreset("underline", 1000), animDuration: 1, animOut: "erase" as const, stretch: false };
    expect(shapeProgress(s, 0, 4)).toMatchObject({ a: 0, b: 0 });
    expect(shapeProgress(s, 0.5, 4).b).toBeCloseTo(0.5);
    expect(shapeProgress(s, 2, 4)).toMatchObject({ a: 0, b: 1, animating: false });
    expect(shapeProgress(s, 3.5, 4).a).toBeCloseTo(0.5);
    const back = shapeProgress({ ...s, direction: "reverse" }, 0.5, 4);
    expect([back.a, back.b]).toEqual([expect.closeTo(0.5), 1]);
    const mid = shapeProgress({ ...s, direction: "center" }, 0.5, 4);
    expect([mid.a, mid.b]).toEqual([expect.closeTo(0.25), expect.closeTo(0.75)]);
  });
});

describe("drawing over the whole clip", () => {
  it("is the default for new shapes and stretches to the exit; off, the shape is drawn in its own time and stays", () => {
    const s = { ...shapePreset("arrow", 1000), animDuration: 0.5, animOut: "fade" as const };
    expect(s.stretch).toBe(true);
    // 4 s clip, 0.5 s exit: drawn over 3.5 s.
    expect(shapeProgress(s, 1.75, 4).b).toBeCloseTo(0.5);
    expect(shapeProgress(s, 3.5, 4).b).toBe(1);
    const fixed = { ...s, stretch: false };
    expect(shapeProgress(fixed, 0.5, 4).b).toBe(1);
    expect(shapeProgress(fixed, 2, 4)).toMatchObject({ b: 1, alpha: 1, animating: false });
  });
});

describe("mirrored lines and arrows", () => {
  it("runs right to left when flipped horizontally and bows the other way when flipped vertically", () => {
    const s = { ...shapePreset("arrowCurved", 1000), width: 100 };
    const plain = outline(s).pts;
    const back = outline({ ...s, flipX: true }).pts;
    const under = outline({ ...s, flipY: true }).pts;
    expect(plain[0][0]).toBeCloseTo(-50);
    expect(back[0][0]).toBeCloseTo(50);
    expect(back[back.length - 1][0]).toBeCloseTo(-50);
    // The bow peaks halfway, upwards normally (negative y), downwards when flipped.
    expect(plain[24][1]).toBeLessThan(0);
    expect(under[24][1]).toBeCloseTo(-plain[24][1]);
  });
});

describe("closed areas", () => {
  it("corners are fractions of the box; smooth ones pass through every corner; flips mirror them", () => {
    const s = { ...shapePreset("area", 1080), width: 200, height: 100, points: [-0.5, -0.5, 0.5, -0.5, 0, 0.5] };
    expect(areaPoints(s)).toEqual([
      [-100, -50],
      [100, -50],
      [0, 50],
    ]);
    expect(outline(s).closed).toBe(true);
    const smooth = areaPoints({ ...s, smooth: true });
    expect(smooth).toHaveLength(24);
    expect(smooth[8][0]).toBeCloseTo(100);
    expect(smooth[8][1]).toBeCloseTo(-50);
    expect(areaPoints({ ...s, flipX: true })[1]).toEqual([-100, -50]);
  });

  it("is placed as a clip boxed round its corners", () => {
    const p = { clips: [], tracks: [{ id: "v2", kind: "video", locked: false }], media: [], settings: { width: 1080, height: 1920, fps: 30 } } as unknown as Project;
    const id = insertArea(p, [[-100, 0], [100, -50], [50, 150]], true, "Area", "v2", 2)!;
    const c = p.clips.find((x) => x.id === id)!;
    expect(c.transform).toMatchObject({ x: 0, y: 50 });
    expect(c.shape).toMatchObject({ kind: "area", width: 200, height: 200, smooth: true, stretch: true });
    expect(c.shape!.points).toEqual([-0.5, -0.25, 0.5, -0.5, 0.25, 0.5]);
  });
});
