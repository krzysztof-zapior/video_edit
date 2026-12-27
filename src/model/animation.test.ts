import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  animatedValue,
  ease,
  keyframeTimes,
  resolveTransform,
  resolveVolume,
  setAnimatedValue,
  toggleKeyframe,
  volumeExpression,
} from "edit-shared/model/animation";
import { splitClips } from "edit-shared/model/ops";
import type { Clip, Project } from "edit-shared/model/project";

const FRAME = { width: 1920, height: 1080, fps: 30 };

function clip(over: Partial<Clip> = {}): Clip {
  return {
    id: "c",
    mediaId: "m",
    trackId: "v1",
    start: 10,
    in: 2,
    out: 6, // 4 s long
    name: "c",
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    volume: 1,
    ...over,
  };
}

describe("easing", () => {
  it("hits the ends and shapes the middle", () => {
    for (const e of ["linear", "easeIn", "easeOut", "easeInOut"] as const) {
      expect(ease(e, 0)).toBe(0);
      expect(ease(e, 1)).toBe(1);
    }
    expect(ease("easeIn", 0.5)).toBeLessThan(0.5);
    expect(ease("easeOut", 0.5)).toBeGreaterThan(0.5);
    expect(ease("hold", 0.9)).toBe(0);
  });
});

describe("keyframes", () => {
  it("interpolates in source time and holds outside the range", () => {
    const c = clip({ keyframes: { scale: [{ t: 3, v: 1, ease: "linear" }, { t: 5, v: 2, ease: "linear" }] } });
    expect(animatedValue(c, "scale", 10)).toBe(1); // source 2 < first key
    expect(animatedValue(c, "scale", 12)).toBe(1.5); // source 4
    expect(animatedValue(c, "scale", 13.5)).toBe(2); // source 5.5
  });

  it("stay on the same footage frame after a split", () => {
    const c = clip({ keyframes: { x: [{ t: 2, v: 0, ease: "linear" }, { t: 6, v: 400, ease: "linear" }] } });
    const p = { clips: [c], tracks: [{ id: "v1", locked: false }] } as unknown as Project;
    splitClips(p, 12);
    const right = p.clips.find((x) => x.id !== "c")!;
    expect(animatedValue(right, "x", 13)).toBeCloseTo(animatedValue(clip({ keyframes: c.keyframes }), "x", 13));
  });

  it("toggle adds the current value, edits update, and removing the last restores a static value", () => {
    const c = clip();
    c.transform.scale = 1.4;
    toggleKeyframe(c, "scale", 11, 30);
    expect(c.keyframes?.scale).toEqual([{ t: 3, v: 1.4, ease: "linear" }]);
    setAnimatedValue(c, "scale", 2, 13, 30);
    expect(c.keyframes?.scale?.map((k) => k.t)).toEqual([3, 5]);
    expect(animatedValue(c, "scale", 12)).toBeCloseTo(1.7);
    setAnimatedValue(c, "scale", 1.6, 11 + 0.01, 30); // within half a frame: same keyframe
    expect(c.keyframes?.scale?.[0].v).toBe(1.6);
    toggleKeyframe(c, "scale", 13, 30);
    toggleKeyframe(c, "scale", 11, 30);
    expect(c.keyframes?.scale).toBeUndefined();
    expect(c.transform.scale).toBe(1.6);
    expect(keyframeTimes(c)).toEqual([]);
  });
});

describe("resolveTransform", () => {
  it("fades opacity at both ends", () => {
    const c = clip({ fadeIn: 1, fadeOut: 2 });
    expect(resolveTransform(c, 10, FRAME).opacity).toBe(0);
    expect(resolveTransform(c, 10.5, FRAME).opacity).toBeCloseTo(0.5);
    expect(resolveTransform(c, 11.5, FRAME).opacity).toBe(1);
    expect(resolveTransform(c, 13, FRAME).opacity).toBeCloseTo(0.5);
  });

  it("rolls credits at one speed over the whole clip, whatever its length", () => {
    const c = clip({ text: { roll: true } as Clip["text"] });
    const h = 3000; // taller than the frame
    const reach = 1080 / 2 + h / 2;
    expect(resolveTransform(c, 10, FRAME, h).y).toBeCloseTo(reach);
    expect(resolveTransform(c, 12, FRAME, h).y).toBeCloseTo(0);
    expect(resolveTransform(c, 14, FRAME, h).y).toBeCloseTo(-reach);
    // Lengthened to 12 s: still even, just slower.
    c.out = 14;
    const ys = [10, 13, 16, 19, 22].map((t) => resolveTransform(c, t, FRAME, h).y);
    for (let i = 1; i < ys.length; i++) expect(ys[i - 1] - ys[i]).toBeCloseTo(reach / 2);
    // Moving the text shifts the whole roll.
    c.transform.x = 100;
    c.transform.y = 50;
    expect(resolveTransform(c, 16, FRAME, h)).toMatchObject({ x: 100, y: 50 });
  });

  it("combines Ken Burns (with its turn) and rotation keyframes", () => {
    const c = clip({
      kenBurns: { from: { scale: 1, x: 0, y: 0, rotation: 0 }, to: { scale: 1.4, x: 0, y: 0, rotation: 10 }, ease: "linear" },
      // Source time 2..6 (the clip runs 10..14 on the timeline): a quarter turn of its own.
      keyframes: { rotation: [{ t: 2, v: 0, ease: "linear" }, { t: 6, v: 90, ease: "linear" }] },
    });
    const mid = resolveTransform(c, 12, FRAME);
    expect(mid.scale).toBeCloseTo(1.2);
    expect(mid.rotation).toBeCloseTo(45 + 5);
    expect(resolveTransform(c, 14, FRAME).rotation).toBeCloseTo(100);
  });

  it("stretches Ken Burns over the whole clip", () => {
    const c = clip({ kenBurns: { from: { scale: 1, x: 0, y: 0 }, to: { scale: 1.4, x: 0.1, y: 0 }, ease: "linear" } });
    const mid = resolveTransform(c, 12, FRAME);
    expect(mid.scale).toBeCloseTo(1.2);
    expect(mid.x).toBeCloseTo(0.05 * 1920);
    // Trimming the clip re-stretches the move to the new length.
    c.out = 4;
    expect(resolveTransform(c, 11, FRAME).scale).toBeCloseTo(1.2);
  });

  it("slides in from the left and out to the right", () => {
    const c = clip({ intro: { kind: "slideLeft", duration: 1 }, outro: { kind: "slideRight", duration: 1 } });
    expect(resolveTransform(c, 10, FRAME).x).toBe(-1920);
    expect(resolveTransform(c, 11, FRAME).x).toBe(0);
    expect(resolveTransform(c, 12, FRAME).x).toBe(0);
    expect(resolveTransform(c, 13.999, FRAME).x).toBeGreaterThan(1900);
  });

  it("shrinks overlapping intro and outro to fit the clip", () => {
    const c = clip({ intro: { kind: "zoom", duration: 3 }, outro: { kind: "zoom", duration: 3 } });
    // 4 s clip: each gets 2 s, so the midpoint is at rest.
    expect(resolveTransform(c, 12, FRAME).scale).toBeCloseTo(1);
  });
});

describe("audio volume", () => {
  it("combines keyframes and equal-power fades", () => {
    const c = clip({ fadeIn: 1, keyframes: { volume: [{ t: 2, v: 1, ease: "linear" }, { t: 6, v: 0.5, ease: "linear" }] } });
    expect(resolveVolume(c, 10)).toBe(0);
    expect(resolveVolume(c, 10.5)).toBeCloseTo(Math.sin(Math.PI / 4) * 0.9375);
    expect(resolveVolume(c, 12)).toBeCloseTo(0.75);
  });
});

function ffmpegAvailable() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

describe.runIf(ffmpegAvailable())("FFmpeg volume expression", () => {
  /** Runs a constant 1.0 signal through the expression and samples the gain FFmpeg applied. */
  function ffmpegGains(expr: string, duration: number, times: number[]): number[] {
    const rate = 8000;
    const raw = execFileSync(
      "ffmpeg",
      [
        "-v", "error",
        "-f", "lavfi",
        "-i", `aevalsrc=1:s=${rate}:d=${duration}`,
        "-af", `asetnsamples=n=8,volume='${expr}':eval=frame`,
        "-f", "f32le", "-",
      ],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
    return times.map((t) => samples[Math.round(t * rate)]);
  }

  it("matches resolveVolume for keyframes, easing and fades", () => {
    const c = clip({
      fadeIn: 0.5,
      fadeOut: 1,
      keyframes: {
        volume: [
          { t: 2.5, v: 1, ease: "easeInOut" },
          { t: 4, v: 0.3, ease: "hold" },
          { t: 5, v: 1.5, ease: "linear" },
        ],
      },
    });
    // Render the segment starting 0.25 s into the clip, as a range export would.
    const offset = 0.25;
    const expr = volumeExpression(c, offset, 0.8);
    const times = [0.05, 0.2, 0.6, 1.0, 1.6, 2.2, 2.9, 3.4, 3.7];
    const got = ffmpegGains(expr, 4 - offset, times);
    times.forEach((t, i) => {
      const expected = resolveVolume(c, c.start + offset + t) * 0.8;
      expect(got[i]).toBeCloseTo(expected, 2);
    });
  });
});
