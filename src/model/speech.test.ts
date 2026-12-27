import { describe, expect, it } from "vitest";
import { DUCK_ATTACK, DUCK_RELEASE, duckExpression, duckGain, duckWeight, voiceSpans } from "./duck";
import { cutSpans, groupPauses, jointPauses, silenceGroups } from "./silence";
import { autoThreshold, LEVEL_WINDOW, noiseFloor, silenceCuts, speechSpans } from "./speech";
import type { Clip, Project } from "edit-shared/model/project";

/** Readings: speech (-20 dB) in the given seconds, background (-60 dB) elsewhere. */
function levels(seconds: number, speech: [number, number][]): Float32Array {
  const out = new Float32Array(Math.round(seconds / LEVEL_WINDOW));
  for (let i = 0; i < out.length; i++) {
    const t = (i + 0.5) * LEVEL_WINDOW;
    out[i] = speech.some(([a, b]) => t >= a && t < b) ? -20 : -60;
  }
  return out;
}

// 10 s: words at 1–3 s and 5–8 s.
const L = levels(10, [
  [1, 3],
  [5, 8],
]);

function clip(over: Partial<Clip>): Clip {
  return { id: "c", mediaId: "m", trackId: "a1", start: 0, in: 0, out: 10, name: "c", transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }, volume: 1, ...over };
}

function project(clips: Clip[], tracks = ["v1", "a1", "a2"]): Project {
  return {
    clips,
    tracks: tracks.map((id) => ({ id, kind: id[0] === "v" ? "video" : "audio", name: id.toUpperCase(), muted: false, locked: false, hidden: false, volume: 1 })),
    media: [{ id: "m", path: "voice.wav", hasAudio: true }, { id: "music", path: "music.mp3", hasAudio: true }],
    settings: { width: 1080, height: 1920, fps: 25 },
  } as unknown as Project;
}

describe("speech and silence", () => {
  it("finds the background and a threshold between it and the voice", () => {
    expect(noiseFloor(L)).toBe(-60);
    const thr = autoThreshold(L);
    expect(thr).toBeGreaterThan(-60);
    expect(thr).toBeLessThan(-20);
  });

  it("cuts pauses less a margin next to words, and the whole of them at the ends", () => {
    const cuts = silenceCuts(L, 0, 10, { threshold: -40, minLength: 0.5, margin: 0.1 });
    expect(cuts.map((c) => [c.from, c.to].map((v) => +v.toFixed(2)))).toEqual([
      [0, 0.9],
      [3.1, 4.9],
      [8.1, 10],
    ]);
    // Pauses shorter than the minimum stay.
    expect(silenceCuts(L, 0, 10, { threshold: -40, minLength: 2.5, margin: 0.1 })).toHaveLength(0);
    expect(speechSpans(L, 0, 10, -40).map((s) => [s.from, s.to].map((v) => +v.toFixed(2)))).toEqual([
      [1, 3],
      [5, 8],
    ]);
  });

  it("removes the pauses from linked picture and sound, closing up, and leaves other tracks alone", () => {
    const v = clip({ id: "v", trackId: "v1", linkId: "L" });
    const a = clip({ id: "a", linkId: "L" });
    const music = clip({ id: "music", mediaId: "music", trackId: "a2", out: 12 });
    const p = project([v, a, music]);
    const groups = silenceGroups(p, ["v"]);
    expect(groups.map((g) => g.voice.id)).toEqual(["a"]);
    // Margins of 0.12 s land on whole frames at 25 fps (cuts are rounded to frames).
    const spans = jointPauses(groups, [groupPauses(groups[0], L, { threshold: -40, minLength: 0.5, margin: 0.12 }, 25)]);
    cutSpans(p, spans, new Set(["v1", "a1"]), true);
    const on = (track: string) => p.clips.filter((c) => c.trackId === track).sort((x, y) => x.start - y.start);
    // Kept: 0.88–3.12 and 4.88–8.12 of the source, back to back from 0.
    for (const track of ["v1", "a1"]) {
      expect(on(track).map((c) => [c.start, c.in, c.out].map((x) => +x.toFixed(2)))).toEqual([
        [0, 0.88, 3.12],
        [2.24, 4.88, 8.12],
      ]);
    }
    // Picture and sound pieces stay linked in pairs.
    const [v1, v2] = on("v1");
    const [a1, a2] = on("a1");
    expect(v1.linkId).toBe(a1.linkId);
    expect(v2.linkId).toBe(a2.linkId);
    expect(v1.linkId).not.toBe(v2.linkId);
    expect(on("a2")[0]).toMatchObject({ start: 0, out: 12 });
  });

  it("cuts a range from every track, closing up or leaving the gap", () => {
    for (const close of [true, false]) {
      const p = project([clip({ id: "v", trackId: "v1", linkId: "L" }), clip({ id: "a", linkId: "L" }), clip({ id: "m", trackId: "a2", out: 12 })]);
      cutSpans(p, [{ from: 2, to: 5 }], new Set(["v1", "a1", "a2"]), true, close);
      const on = (track: string) => p.clips.filter((c) => c.trackId === track).sort((x, y) => x.start - y.start).map((c) => [c.start, c.in, c.out]);
      const after = close ? 2 : 5;
      for (const track of ["v1", "a1"]) expect(on(track)).toEqual([[0, 0, 2], [after, 5, 10]]);
      expect(on("a2")).toEqual([[0, 0, 2], [after, 5, 12]]);
    }
  });

  it("only splits when asked to", () => {
    const p = project([clip({ id: "a" })]);
    const g = silenceGroups(p, ["a"]);
    cutSpans(p, groupPauses(g[0], L, { threshold: -40, minLength: 0.5, margin: 0.1 }, 25), new Set(["a1"]), false);
    expect(p.clips).toHaveLength(5);
    expect(Math.max(...p.clips.map((c) => c.start + c.out - c.in))).toBeCloseTo(10);
  });

  it("never cuts into another selected voice's words", () => {
    const one = clip({ id: "one" });
    const two = clip({ id: "two", trackId: "a2" });
    const p = project([one, two]);
    const groups = silenceGroups(p, ["one", "two"]);
    const o = { threshold: -40, minLength: 0.5, margin: 0 };
    const other = levels(10, [[3.5, 4.5]]); // speaks in the first one's pause
    const spans = jointPauses(groups, [groupPauses(groups[0], L, o, 25), groupPauses(groups[1], other, o, 25)]);
    expect(spans.some((s) => s.from < 4.5 - 1e-6 && s.to > 3.5 + 1e-6)).toBe(false);
    expect(spans.length).toBeGreaterThan(0);
  });
});

describe("ducking", () => {
  it("dips the music around speech on the other tracks, with lead-in and recovery", () => {
    const p = project([clip({ id: "voice", start: 2 }), clip({ id: "music", mediaId: "music", trackId: "a2", out: 14 })]);
    p.tracks[2].duck = { depth: -12 };
    const spans = voiceSpans(p, p.tracks[2], (path) => (path === "voice.wav" ? L : levels(14, [[0, 14]])))!;
    // Words at 3–5 s and 7–10 s on the timeline; the 2 s pause is longer than the hold, so two dips.
    expect(spans.map((s) => [s.from, s.to].map((v) => +v.toFixed(2)))).toEqual([
      [3, 5],
      [7, 10],
    ]);
    expect(duckWeight(spans, 1)).toBe(0);
    expect(duckWeight(spans, 3 - DUCK_ATTACK / 2)).toBeCloseTo(0.5);
    expect(duckWeight(spans, 4)).toBe(1);
    expect(duckWeight(spans, 5 + DUCK_RELEASE / 2)).toBeCloseTo(0.5);
    expect(duckGain(-12, 1)).toBeCloseTo(0.2512, 3);
    // Readings still being measured: no dips yet.
    expect(voiceSpans(p, p.tracks[2], () => undefined)).toBeNull();
  });

  it("writes the same curve for FFmpeg", () => {
    const spans = [{ from: 3, to: 5 }];
    const expr = duckExpression(spans, -12, 2, 2, 9);
    // Evaluate with JS in place of FFmpeg's functions.
    const f = new Function("t", "clip", `const min=Math.min;return ${expr};`) as (t: number, clip: (x: number, a: number, b: number) => number) => number;
    const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
    for (const tl of [2.5, 2.9, 3.5, 5.3, 6]) expect(f(tl - 2, clamp)).toBeCloseTo(duckGain(-12, duckWeight(spans, tl)), 6);
    expect(duckExpression(spans, -12, 0, 8, 9)).toBe("1");
  });
});
