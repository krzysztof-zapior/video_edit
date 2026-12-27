import { describe, expect, it } from "vitest";
import { pieceAt } from "./audioScheduler";
import type { Clip } from "edit-shared/model/project";

const clip = (start: number, inPoint: number, len: number) =>
  ({ id: "c", mediaId: "m", trackId: "a1", start, in: inPoint, out: inPoint + len }) as Clip;

describe("pieceAt (preview audio queueing)", () => {
  it("moves on at a chunk boundary even when rounding lands just before it", () => {
    // 11.383333 s into the file plus (96.533333 - 92.916667) computes as 14.999999999999993.
    const c = clip(92.91666666666667, 11.383333333333333, 60);
    const end = c.start + 60;
    const a = 96.53333333333333;
    const { k, b } = pieceAt(c, a, end);
    expect(k).toBe(3);
    expect(b).toBeGreaterThan(a + 1);
  });

  it("always progresses to the clip end", () => {
    for (const [start, inPoint] of [
      [95.09166666666667, 5.083333333333333],
      [87.7, 19.683333333333334],
      [118.70333333333333, 0],
    ]) {
      const c = clip(start, inPoint, 61.284);
      const end = c.start + 61.284;
      let a = c.start;
      let steps = 0;
      while (a < end - 1e-6 && steps < 100) {
        const { b } = pieceAt(c, a, end);
        expect(b).toBeGreaterThan(a);
        a = b;
        steps++;
      }
      expect(a).toBeCloseTo(end, 6);
      expect(steps).toBeLessThanOrEqual(14);
    }
  });
});

describe("pieceAt with clip speed", () => {
  it("reads chunks at the source time and ends pieces where a chunk ends on the timeline", () => {
    // 2× speed: 1 s of timeline is 2 s of the file. Starts 3 s into the file (in = 1.5 clip seconds).
    const c = { ...clip(10, 1.5, 10), speed: 2 } as Clip;
    const { k, b } = pieceAt(c, 10, 20);
    expect(k).toBe(0); // file seconds 3..5 are chunk 0
    expect(b).toBeCloseTo(11); // chunk 0 ends at file 5 s = 1 s later on the timeline
    expect(pieceAt(c, 11, 20)).toEqual({ k: 1, b: expect.closeTo(13.5, 6) });
  });
});
