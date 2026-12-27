import { describe, expect, it } from "vitest";
import { kWeighting, LoudnessReadings, lufs } from "./loudness";

describe("loudness meter", () => {
  it("uses the BS.1770 K-weighting filters at 48 kHz", () => {
    const [shelf, hp] = kWeighting(48000);
    const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
    close(shelf, [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]);
    close(hp, [1, -2, 1, -1.99004745483398, 0.99007225036621]);
  });

  it("gives momentary, short-term and gated integrated loudness from 100 ms blocks", () => {
    const r = new LoudnessReadings();
    const at = (l: number) => Math.pow(10, (l + 0.691) / 10);
    // 10 s at -14 LUFS, then 10 s near silence: the silence is gated out of the integrated value.
    for (let i = 0; i < 100; i++) r.add(at(-14));
    expect(r.momentary()).toBeCloseTo(-14, 6);
    expect(r.shortTerm()).toBeCloseTo(-14, 6);
    for (let i = 0; i < 100; i++) r.add(at(-80));
    expect(r.momentary()).toBeCloseTo(-80, 6);
    expect(Math.abs(r.integrated() + 14)).toBeLessThan(0.1);
    // A quiet but audible passage (-30, below the -10 LU relative gate) is left out too.
    for (let i = 0; i < 100; i++) r.add(at(-30));
    // (Gating blocks straddling the change still count, hence a hair below -14.)
    expect(Math.abs(r.integrated() + 14)).toBeLessThan(0.1);
    expect(r.maxShortTerm).toBeCloseTo(-14, 6);
    expect(r.seconds).toBe(30);
    r.reset();
    expect(r.integrated()).toBe(-Infinity);
    expect(lufs(0)).toBe(-Infinity);
  });
});
