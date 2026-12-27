import { describe, expect, it } from "vitest";
import { animatedValue, setAnimatedValue, toggleKeyframe } from "edit-shared/model/animation";
import { neutralGrade, type RGB } from "edit-shared/model/grade";
import { bakeLook, isBuiltinLook, LOOK_IDS, lookFunction, lookPath } from "edit-shared/model/looks";
import type { Clip } from "edit-shared/model/project";

describe("built-in looks", () => {
  it("black & white and noir remove colour", () => {
    for (const id of ["bw", "noir"] as const) {
      const [r, g, b] = lookFunction(lookPath(id))!([0.9, 0.3, 0.1]);
      expect(r).toBeCloseTo(g, 6);
      expect(g).toBeCloseTo(b, 6);
    }
  });

  it("sepia is warm: red over green over blue", () => {
    const [r, g, b] = lookFunction(lookPath("sepia"))!([0.5, 0.5, 0.5]);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });

  it("every look stays in range and bakes into a full LUT", () => {
    const corners: RGB[] = [[0, 0, 0], [1, 1, 1], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (const id of LOOK_IDS) {
      for (const c of corners) for (const v of lookFunction(lookPath(id))!(c)) expect(v).toBeGreaterThanOrEqual(0);
      const lut = bakeLook(lookPath(id), 9);
      expect(lut.data.length).toBe(9 ** 3 * 4);
      expect(lut.data.every((v) => v >= 0 && v <= 1)).toBe(true);
    }
    expect(isBuiltinLook("builtin:sepia")).toBe(true);
    expect(isBuiltinLook("C:/luts/a.cube")).toBe(false);
  });
});

describe("animated LUT strength", () => {
  it("keyframes fade a look over the clip", () => {
    const c: Clip = {
      id: "c",
      mediaId: "m",
      trackId: "v1",
      start: 0,
      in: 0,
      out: 4,
      name: "c",
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      volume: 1,
      grade: { ...neutralGrade(), lut: { path: lookPath("bw"), name: "bw", intensity: 1 } },
    };
    toggleKeyframe(c, "lut", 0, 30);
    setAnimatedValue(c, "lut", 0, 2, 30);
    expect(animatedValue(c, "lut", 0)).toBe(1);
    expect(animatedValue(c, "lut", 1)).toBeCloseTo(0.5);
    expect(animatedValue(c, "lut", 3)).toBe(0);
  });
});
