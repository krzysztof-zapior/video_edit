import { describe, expect, it } from "vitest";
import { applyGrade, bakeCurve, curvesTable, gradeParams, isNeutral, neutralGrade, parseCube, wheelChroma, whiteBalance } from "edit-shared/model/grade";

const luma = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe("grade", () => {
  it("a neutral grade changes nothing", () => {
    const g = neutralGrade();
    expect(isNeutral(g)).toBe(true);
    for (const c of [[0, 0, 0], [0.2, 0.5, 0.9], [1, 1, 1]] as [number, number, number][]) {
      applyGrade(g, c).forEach((v, i) => expect(v).toBeCloseTo(c[i], 6));
    }
  });

  it("exposure +1 doubles linear values (before clipping)", () => {
    const g = { ...neutralGrade(), exposure: 1 };
    expect(applyGrade(g, [0.2, 0.3, 0.1])).toEqual([0.4, 0.6, 0.2].map((v) => expect.closeTo(v, 6)));
    expect(isNeutral(g)).toBe(false);
  });

  it("saturation 0 gives grey with the same luma", () => {
    const g = { ...neutralGrade(), saturation: 0 };
    const c = applyGrade(g, [0.8, 0.2, 0.4]);
    expect(c[0]).toBeCloseTo(c[1], 6);
    expect(c[1]).toBeCloseTo(c[2], 6);
    expect(c[0]).toBeCloseTo(luma([0.8, 0.2, 0.4]), 6);
  });

  it("white balance warms without changing brightness", () => {
    const wb = whiteBalance(50, 0);
    expect(wb[0]).toBeGreaterThan(1);
    expect(wb[2]).toBeLessThan(1);
    expect(luma(wb)).toBeCloseTo(1, 6);
  });

  it("wheel pucks shift hue but not luma", () => {
    for (const w of [{ x: 0.5, y: 0, m: 0 }, { x: 0, y: -0.7, m: 0 }, { x: 0.3, y: 0.4, m: 0 }]) {
      expect(luma(wheelChroma(w))).toBeCloseTo(0, 3);
    }
    // Pushing gain towards red (Cr up) makes highlights redder.
    const g = { ...neutralGrade(), gain: { x: 0, y: 0.5, m: 0 } };
    const c = applyGrade(g, [0.8, 0.8, 0.8]);
    expect(c[0]).toBeGreaterThan(c[2]);
    expect(gradeParams(g).gain[0]).toBeGreaterThan(1);
  });

  it("lift moves shadows, gain moves highlights", () => {
    const lifted = applyGrade({ ...neutralGrade(), lift: { x: 0, y: 0, m: 0.1 } }, [0, 0, 0]);
    expect(lifted[0]).toBeCloseTo(0.1, 6);
    const gained = applyGrade({ ...neutralGrade(), gain: { x: 0, y: 0, m: -0.5 } }, [1, 1, 1]);
    expect(gained[0]).toBeCloseTo(0.5, 6);
  });
});

describe("curves", () => {
  it("bake the identity line exactly and stay monotone through points", () => {
    const id = bakeCurve([[0, 0], [1, 1]]);
    expect(id[0]).toBe(0);
    expect(id[255]).toBe(1);
    expect(id[128]).toBeCloseTo(128 / 255, 5);
    const s = bakeCurve([[0, 0], [0.25, 0.15], [0.75, 0.9], [1, 1]]);
    for (let i = 1; i < 256; i++) expect(s[i]).toBeGreaterThanOrEqual(s[i - 1] - 1e-6);
    expect(s[Math.round(0.25 * 255)]).toBeCloseTo(0.15, 2);
  });

  it("apply channel curves after the master curve", () => {
    const g = neutralGrade();
    g.curves.master = [[0, 0], [1, 0.5]];
    g.curves.r = [[0, 1], [1, 1]];
    const t = curvesTable(g.curves);
    expect(t[255 * 4 + 1]).toBe(Math.round(0.5 * 255));
    expect(t[0]).toBe(255);
  });
});

describe(".cube LUTs", () => {
  it("parse size, title, domain and entries in red-fastest order", () => {
    const lines = ['TITLE "Invert"', "LUT_3D_SIZE 2", "DOMAIN_MIN 0 0 0", "DOMAIN_MAX 1 1 1"];
    for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) lines.push(`${1 - r} ${1 - g} ${1 - b}`);
    const lut = parseCube(lines.join("\n"));
    expect(lut.size).toBe(2);
    expect(lut.title).toBe("Invert");
    expect([...lut.data.slice(0, 4)]).toEqual([1, 1, 1, 1]);
    expect([...lut.data.slice(4, 8)]).toEqual([0, 1, 1, 1]);
  });

  it("reject 1D and truncated files", () => {
    expect(() => parseCube("LUT_1D_SIZE 16")).toThrow(/1D/);
    expect(() => parseCube("LUT_3D_SIZE 2\n0 0 0")).toThrow(/Expected 8/);
  });
});
