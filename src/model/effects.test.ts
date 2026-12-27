import { describe, expect, it } from "vitest";
import { addEffect, effectMotion, flashAlpha, lookAmount } from "edit-shared/model/effects";
import { splitClips } from "edit-shared/model/ops";
import type { Clip, Project } from "edit-shared/model/project";

function project(): Project {
  const clip: Clip = { id: "c", mediaId: "m", trackId: "v1", start: 10, in: 2, out: 8, name: "c", transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }, volume: 1 };
  return { clips: [clip], tracks: [{ id: "v1", kind: "video", locked: false }], media: [], settings: { width: 1080, height: 1920, fps: 30 } } as unknown as Project;
}

describe("clip effects", () => {
  it("start a punch-in where it was dropped and hold it, or bounce back", () => {
    const p = project();
    const id = addEffect(p, "c", "punch", 12)!;
    const c = p.clips[0];
    expect(c.effects![0]).toMatchObject({ id, at: 4 }); // clip time: in 2 + 2 s in
    expect(effectMotion(c, 11.9, 1080).scale).toBe(1);
    expect(effectMotion(c, 12.5, 1080).scale).toBeCloseTo(1.18);
    c.effects![0].bounce = true;
    expect(effectMotion(c, 12 + 0.075, 1080).scale).toBeCloseTo(1.18);
    expect(effectMotion(c, 12.5, 1080).scale).toBeCloseTo(1);
  });

  it("shake dies away and a flash fades out; looks cover the whole clip, once each", () => {
    const p = project();
    addEffect(p, "c", "shake", 10);
    addEffect(p, "c", "flash", 13);
    expect(addEffect(p, "c", "vignette", 10)).not.toBeNull();
    expect(addEffect(p, "c", "vignette", 14)).toBeNull();
    const c = p.clips[0];
    const moved = [10.1, 10.2, 10.3].some((t) => Math.abs(effectMotion(c, t, 1080).x) > 1);
    expect(moved).toBe(true);
    expect(effectMotion(c, 11, 1080)).toEqual({ scale: 1, x: 0, y: 0, rotation: 0 });
    expect(flashAlpha(c, 12.9)).toBe(0);
    expect(flashAlpha(c, 13)).toBeCloseTo(0.8);
    expect(flashAlpha(c, 14)).toBe(0);
    expect(lookAmount(c, "vignette")).toBe(0.5);
    expect(lookAmount(c, "grain")).toBe(0);
  });

  it("stay on their frame when the clip is split", () => {
    const p = project();
    addEffect(p, "c", "flash", 14);
    splitClips(p, 12);
    const right = p.clips.find((x) => x.start === 12)!;
    expect(flashAlpha(right, 14)).toBeCloseTo(0.8);
    expect(flashAlpha(p.clips.find((x) => x.start === 10)!, 11.9)).toBe(0);
  });
});
