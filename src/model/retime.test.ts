import { describe, expect, it } from "vitest";
import { cropRect } from "edit-shared/engine/compositor";
import { clipSourceAt, clipSpeedAt, insertFreeze, rampAverage, setSpeedRamp } from "edit-shared/model/retime";
import { clipEnd, toSource } from "edit-shared/model/time";
import type { Clip, Project } from "edit-shared/model/project";

function project(): Project {
  const clip = (id: string, trackId: string, start: number, over: Partial<Clip> = {}): Clip => ({
    id,
    mediaId: "m",
    trackId,
    start,
    in: 2,
    out: 8,
    name: id,
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    volume: 1,
    ...over,
  });
  return {
    clips: [clip("v", "v1", 0, { linkId: "L" }), clip("a", "a1", 0, { linkId: "L" }), clip("next", "v1", 6), clip("music", "a2", 0, { out: 20, in: 0 })],
    tracks: ["v1", "a1", "a2"].map((id) => ({ id, kind: id[0] === "v" ? "video" : "audio", name: id, muted: false, locked: false, hidden: false, volume: 1 })),
    media: [{ id: "m", kind: "video", path: "f.mp4", duration: 30, hasAudio: true }],
    settings: { width: 1080, height: 1920, fps: 30 },
  } as unknown as Project;
}

describe("speed ramps", () => {
  it("keep the same footage, play it at the ramp's speeds, and change the clip's length", () => {
    const p = project();
    const v = p.clips[0];
    const from = toSource(v, v.in);
    const to = toSource(v, v.out);
    setSpeedRamp(p, "v", { kind: "velocity", fast: 3, slow: 0.3 });
    // Same footage, start to end.
    expect(clipSourceAt(v, v.start)).toBeCloseTo(from, 6);
    expect(clipSourceAt(v, clipEnd(v))).toBeCloseTo(to, 6);
    // Length = footage ÷ average speed; what followed on the track moved with it.
    const avg = rampAverage(v.ramp!);
    expect(clipEnd(v) - v.start).toBeCloseTo(6 / avg, 6);
    expect(p.clips.find((c) => c.id === "next")!.start).toBeCloseTo(clipEnd(v), 6);
    // Fast at the ends, slow in the middle, and time always moves forward.
    expect(clipSpeedAt(v, v.start + 0.01)).toBeCloseTo(3, 1);
    expect(clipSpeedAt(v, v.start + (clipEnd(v) - v.start) / 2)).toBeCloseTo(0.3, 1);
    let prev = -Infinity;
    for (let t = v.start; t <= clipEnd(v); t += 0.05) {
      const s = clipSourceAt(v, t);
      expect(s).toBeGreaterThan(prev);
      prev = s;
    }
    // The linked sound is off while the ramp is on, and back when it goes.
    const a = p.clips.find((c) => c.id === "a")!;
    expect(a.disabled).toBe(true);
    setSpeedRamp(p, "v", null);
    expect(v.ramp).toBeUndefined();
    expect(v.speed).toBeUndefined();
    expect(clipEnd(v) - v.start).toBeCloseTo(6, 6);
    expect(a.disabled).toBe(false);
  });
});

describe("freeze frame", () => {
  it("holds the frame at the playhead and pushes the rest of the clip and its sound along", () => {
    const p = project();
    const id = insertFreeze(p, "v", 2, 1.5)!;
    const f = p.clips.find((c) => c.id === id)!;
    expect(f).toMatchObject({ start: 2, hold: 4, trackId: "v1" });
    expect(clipSourceAt(f, 2.7)).toBe(4);
    const on = (track: string) => p.clips.filter((c) => c.trackId === track).sort((a, b) => a.start - b.start);
    // V1: first part, the freeze, the rest (from the same frame on), then the next clip.
    expect(on("v1").map((c) => [c.start, c.in, c.out])).toEqual([
      [0, 2, 4],
      [2, 0, 1.5],
      [3.5, 4, 8],
      [7.5, 2, 8],
    ]);
    // The sound is split and pushed the same way (silence under the freeze); music stays.
    expect(on("a1").map((c) => [c.start, c.in, c.out])).toEqual([
      [0, 2, 4],
      [3.5, 4, 8],
    ]);
    expect(on("a2")[0].start).toBe(0);
  });
});

describe("crop", () => {
  it("turns the cropped edges with phone footage stored sideways", () => {
    const crop = { left: 0.1, top: 0.2, right: 0.3, bottom: 0.4 };
    expect(cropRect(crop, 0)).toEqual([0.1, 0.2, 0.7, 0.6]);
    // Turned 90°: the texture's left edge shows at the bottom, its top on the left, and so on round.
    expect(cropRect(crop, 90)).toEqual([0.4, 0.1, 0.8, 0.7]);
    expect(cropRect(undefined, 90)).toEqual([0, 0, 1, 1]);
  });
});
