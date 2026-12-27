import { describe, expect, it } from "vitest";
import { MAX_ZOOM, MIN_ZOOM } from "../store/editor";
import { rulerScale } from "./rulerScale";

describe("ruler divisions", () => {
  it("name every frame or two at full zoom", () => {
    const s = rulerScale(MAX_ZOOM, 30);
    expect(s.frames).toBe(true);
    expect(s.tick).toBeCloseTo(1 / 30);
    expect(s.every).toBe(1);
  });

  it("show a tick per frame where labels are further apart", () => {
    expect(rulerScale(800, 30)).toEqual({ tick: 1 / 30, every: 5, frames: true });
  });

  it("leave room for labels and always meet the full seconds", () => {
    for (const fps of [24, 25, 30, 50, 60])
      for (let zoom = MIN_ZOOM; zoom <= MAX_ZOOM; zoom *= 1.3) {
        const { tick, every } = rulerScale(zoom, fps);
        const label = tick * every;
        expect(label * zoom).toBeGreaterThanOrEqual(84);
        const ratio = label < 1 ? 1 / label : label;
        expect(ratio).toBeCloseTo(Math.round(ratio), 6);
      }
  });
});
