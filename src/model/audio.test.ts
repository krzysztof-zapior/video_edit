import { execFileSync, spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { busFilters, defaultComp, defaultEq, isAudible, masterFilters, panMatrix } from "./audio";
import { addTrack, newProject, tracksOf } from "edit-shared/model/ops";
import type { Track } from "edit-shared/model/project";

/** |H(f)| in dB of an RBJ biquad, as the Web Audio spec defines BiquadFilterNode. */
function biquadDb(type: "highpass" | "lowshelf" | "peaking" | "highshelf", f0: number, q: number, gain: number, f: number, fs = 48000) {
  const A = Math.pow(10, gain / 40);
  const w0 = (2 * Math.PI * f0) / fs;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (type === "highpass") {
    const alpha = sin / (2 * q);
    [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
    [a0, a1, a2] = [1 + alpha, -2 * cos, 1 - alpha];
  } else if (type === "peaking") {
    const alpha = sin / (2 * q);
    [b0, b1, b2] = [1 + alpha * A, -2 * cos, 1 - alpha * A];
    [a0, a1, a2] = [1 + alpha / A, -2 * cos, 1 - alpha / A];
  } else {
    // Shelves with slope S = 1, as Web Audio uses.
    const alpha = (sin / 2) * Math.sqrt(2);
    const s = 2 * Math.sqrt(A) * alpha;
    if (type === "lowshelf") {
      [b0, b1, b2] = [A * (A + 1 - (A - 1) * cos + s), 2 * A * (A - 1 - (A + 1) * cos), A * (A + 1 - (A - 1) * cos - s)];
      [a0, a1, a2] = [A + 1 + (A - 1) * cos + s, -2 * (A - 1 + (A + 1) * cos), A + 1 + (A - 1) * cos - s];
    } else {
      [b0, b1, b2] = [A * (A + 1 + (A - 1) * cos + s), -2 * A * (A - 1 + (A + 1) * cos), A * (A + 1 + (A - 1) * cos - s)];
      [a0, a1, a2] = [A + 1 - (A - 1) * cos + s, 2 * (A - 1 - (A + 1) * cos), A + 1 - (A - 1) * cos - s];
    }
  }
  const w = (2 * Math.PI * f) / fs;
  const re = (b: number[]) => b[0] + b[1] * Math.cos(-w) + b[2] * Math.cos(-2 * w);
  const im = (b: number[]) => b[1] * Math.sin(-w) + b[2] * Math.sin(-2 * w);
  const num = Math.hypot(re([b0, b1, b2]), im([b0, b1, b2]));
  const den = Math.hypot(re([a0, a1, a2]), im([a0, a1, a2]));
  return 20 * Math.log10(num / den);
}

function track(over: Partial<Track> = {}): Track {
  return { id: "a1", kind: "audio", name: "A1", muted: false, locked: false, hidden: false, volume: 1, ...over };
}

describe("mixer model", () => {
  it("pans like Web Audio's StereoPannerNode", () => {
    expect(panMatrix(0)).toEqual([
      [1, expect.closeTo(0, 9)],
      [0, 1],
    ]);
    // Hard left: everything in the left channel.
    const [[ll, lr], [rl, rr]] = panMatrix(-1);
    expect([ll, lr, rl, rr].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1, 1, 0, 0]);
    const half = panMatrix(0.5);
    expect(half[0][0]).toBeCloseTo(Math.cos(Math.PI / 4));
    expect(half[1][0]).toBeCloseTo(Math.sin(Math.PI / 4));
  });

  it("solo silences the other audio tracks", () => {
    const p = newProject();
    const [a1, a2] = tracksOf(p, "audio");
    expect(isAudible(p, a1)).toBe(true);
    a2.solo = true;
    expect(isAudible(p, a1)).toBe(false);
    expect(isAudible(p, a2)).toBe(true);
    a2.muted = true;
    expect(isAudible(p, a2)).toBe(false);
    addTrack(p, "video");
  });

  it("a flat track needs no filters", () => {
    expect(busFilters(track({ eq: defaultEq() }))).toBe("");
    expect(masterFilters(newProject())).toBe("");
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

describe.runIf(ffmpegAvailable())("export filters match the preview EQ", () => {
  /** RMS level (dB) of a sine at `freq` after `filters`, relative to the dry sine. */
  function gainAt(filters: string, freq: number): number {
    const level = (chain: string) => {
      const r = spawnSync(
        "ffmpeg",
        ["-hide_banner", "-f", "lavfi", "-i", `sine=f=${freq}:r=48000:d=2`, "-af", `${chain}aformat=channel_layouts=stereo,atrim=0.5,volumedetect`, "-f", "null", "-"],
        { encoding: "utf8" },
      );
      const m = /mean_volume: (-?[0-9.]+) dB/.exec(r.stderr);
      if (!m) throw new Error(r.stderr.slice(-400));
      return Number(m[1]);
    };
    return level(filters + ",") - level("");
  }

  it("for every band", { timeout: 60000 }, () => {
    const eq = { ...defaultEq(), highPass: { on: true, freq: 120 }, low: { freq: 200, gain: 6 }, mid: { freq: 1000, gain: -8, q: 1.5 }, high: { freq: 6000, gain: 4 } };
    const t = track({ eq });
    const chain = busFilters(t);
    expect(chain).toContain("highpass");
    for (const f of [60, 250, 1000, 3000, 9000]) {
      const expected =
        biquadDb("highpass", 120, Math.SQRT1_2, 0, f) +
        biquadDb("lowshelf", 200, 1, 6, f) +
        biquadDb("peaking", 1000, 1.5, -8, f) +
        biquadDb("highshelf", 6000, 1, 4, f);
      expect(gainAt(chain, f)).toBeCloseTo(expected, 0);
    }
  });

  it("and pan/compressor chains are valid FFmpeg", { timeout: 30000 }, () => {
    const chain = busFilters(track({ pan: -0.6, comp: defaultComp() }));
    expect(chain).toMatch(/acompressor=.*pan=stereo/);
    expect(() => gainAt(chain, 440)).not.toThrow();
  });
});
