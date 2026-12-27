import { describe, expect, it } from "vitest";
import { resolveVolume } from "edit-shared/model/animation";
import { insertMedia, newProject, splitClips, tracksOf } from "edit-shared/model/ops";
import { insertTitle } from "./titles";
import { effectiveAudioClips, nearestCut, pruneTransitions, setTransition, trackLayerAt, transitionWindow } from "edit-shared/model/transitions";
import { clipEnd } from "edit-shared/model/time";
import type { MediaItem, Project } from "edit-shared/model/project";

function media(id: string, duration: number): MediaItem {
  return {
    id,
    name: id,
    path: id,
    kind: "video",
    duration,
    width: 1920,
    height: 1080,
    fps: 30,
    hasVideo: true,
    hasAudio: true,
    size: 1,
    status: "ready",
  };
}

/** Two linked video+audio clips back to back on V1/A1, each using the middle of a 10 s file. */
function setup() {
  const p: Project = newProject();
  const a = media("a", 10);
  const b = media("b", 10);
  p.media.push(a, b);
  const v1 = tracksOf(p, "video")[0];
  const [va, aa] = insertMedia(p, a, v1.id, 0);
  const [vb, ab] = insertMedia(p, b, v1.id, 10);
  for (const id of [va, aa]) Object.assign(p.clips.find((c) => c.id === id)!, { in: 2, out: 6 }); // 0–4
  for (const id of [vb, ab]) Object.assign(p.clips.find((c) => c.id === id)!, { start: 4, in: 2, out: 6 }); // 4–8
  const get = (id: string) => p.clips.find((c) => c.id === id)!;
  return { p, v1, va, aa, vb, ab, get };
}

describe("transitions", () => {
  it("set on a video cut also crossfades the linked audio", () => {
    const { p, va, aa, get } = setup();
    setTransition(p, va, { kind: "wipeLeft", duration: 1 });
    expect(get(va).transitionOut?.kind).toBe("wipeLeft");
    expect(get(aa).transitionOut?.kind).toBe("wipeLeft");
    setTransition(p, va, null);
    expect(get(va).transitionOut).toBeUndefined();
    expect(get(aa).transitionOut).toBeUndefined();
  });

  it("blends across a window centred on the cut", () => {
    const { p, v1, va, vb } = setup();
    setTransition(p, va, { kind: "dissolve", duration: 1 });
    expect(trackLayerAt(p, v1, 3.4)).toMatchObject({ kind: "clip", clip: { id: va } });
    const mid = trackLayerAt(p, v1, 4);
    expect(mid).toMatchObject({ kind: "transition", from: { id: va }, to: { id: vb } });
    expect(mid?.kind === "transition" && mid.progress).toBeCloseTo(0.5);
    expect(trackLayerAt(p, v1, 4.6)).toMatchObject({ kind: "clip", clip: { id: vb } });
  });

  it("never runs longer than the shorter clip", () => {
    const { va, vb, get } = setup();
    expect(transitionWindow(get(va), get(vb), { kind: "dissolve", duration: 30 }).duration).toBe(4);
  });

  it("finds the nearest cut", () => {
    const { p, v1, va } = setup();
    expect(nearestCut(p, 4.3, 1, v1.id)?.clip.id).toBe(va);
    expect(nearestCut(p, 6, 1, v1.id)).toBeNull();
  });

  it("turns audio transitions into a constant-power crossfade using handles", () => {
    const { p, va, aa, ab } = setup();
    setTransition(p, va, { kind: "dissolve", duration: 1 });
    const eff = effectiveAudioClips(p);
    const ea = eff.find((c) => c.id === aa)!;
    const eb = eff.find((c) => c.id === ab)!;
    expect(clipEnd(ea)).toBeCloseTo(4.5);
    expect(eb.start).toBeCloseTo(3.5);
    expect(eb.in).toBeCloseTo(1.5);
    for (const t of [3.6, 4, 4.4]) {
      const sum = resolveVolume(ea, t) ** 2 + resolveVolume(eb, t) ** 2;
      expect(sum).toBeCloseTo(1, 5);
    }
  });

  it("shrinks the audio overlap when there is no handle", () => {
    const { p, va, aa, ab, get } = setup();
    get(ab).in = 0; // nothing before the incoming clip
    get(ab).out = 4;
    setTransition(p, va, { kind: "dissolve", duration: 1 });
    const eb = effectiveAudioClips(p).find((c) => c.id === ab)!;
    expect(eb.start).toBe(4);
    expect(effectiveAudioClips(p).find((c) => c.id === aa)!.fadeOut).toBeCloseTo(1);
  });
});

describe("titles", () => {
  it("creates media-less text clips on video tracks only", () => {
    const { p } = setup();
    const v2 = tracksOf(p, "video")[1];
    const id = insertTitle(p, "lowerThird", v2.id, 1);
    const clip = p.clips.find((c) => c.id === id)!;
    expect(clip.mediaId).toBe("");
    expect(clip.text?.background).not.toBeNull();
    expect(clip.intro?.kind).toBe("slideLeft");
    expect(insertTitle(p, "title", tracksOf(p, "audio")[0].id, 0)).toBeNull();
  });

  it("sizes templates from the shorter frame edge", () => {
    const { p } = setup();
    const v2 = tracksOf(p, "video")[1];
    const first = insertTitle(p, "title", v2.id, 0);
    const landscape = p.clips.find((c) => c.id === first)!.text!.size;
    p.settings = { ...p.settings, width: 1080, height: 1920 };
    const second = insertTitle(p, "title", v2.id, 10);
    const portrait = p.clips.find((c) => c.id === second)!.text!.size;
    expect(portrait).toBeCloseTo(landscape);
  });
});

describe("transitions follow their cut", () => {
  const two = () => {
    const p: Project = newProject();
    p.media.push({ ...media("a", 10), hasAudio: false }, { ...media("b", 10), hasAudio: false }, { ...media("c", 10), hasAudio: false });
    const [v1] = tracksOf(p, "video");
    const [a] = insertMedia(p, p.media[0], v1.id, 0);
    const [b] = insertMedia(p, p.media[1], v1.id, 10);
    setTransition(p, a, { kind: "dissolve", duration: 1 });
    return { p, v1, a, b };
  };

  it("splitting the outgoing clip keeps one transition, at the original cut", () => {
    const { p, v1, a } = two();
    splitClips(p, 4, new Set([a]));
    expect(trackLayerAt(p, v1, 4)?.kind).toBe("clip");
    expect(trackLayerAt(p, v1, 10)?.kind).toBe("transition");
    expect(p.clips.filter((c) => c.transitionOut)).toHaveLength(1);
  });

  it("is dropped once the clips no longer touch, so it cannot attach to another clip", () => {
    const { p, v1, a, b } = two();
    p.clips.find((c) => c.id === b)!.start = 13;
    p.clips = pruneTransitions(p);
    expect(p.clips.find((c) => c.id === a)!.transitionOut).toBeUndefined();
    insertMedia(p, p.media[2], v1.id, 10);
    expect(trackLayerAt(p, v1, 10)?.kind).toBe("clip");
  });

  it("overwriting the end of the outgoing clip removes its transition", () => {
    const { p, v1, a } = two();
    insertMedia(p, p.media[2], v1.id, 8);
    expect(p.clips.find((c) => c.id === a)!.transitionOut).toBeUndefined();
    expect(trackLayerAt(p, v1, 8)?.kind).toBe("clip");
  });
});
