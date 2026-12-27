import { describe, expect, it } from "vitest";
import {
  clearRange,
  closeGap,
  deleteClips,
  expandLinked,
  findRollPairs,
  gapAt,
  insertMedia,
  replaceClipMedia,
  setClipSpeed,
  markedRange,
  moveClips,
  newProject,
  pasteClips,
  rippleFollowers,
  rippleTrim,
  rollEdit,
  setLinked,
  settleClips,
  slipClips,
  splitClips,
  trimClips,
  tracksOf,
  type TrimOrigin,
} from "edit-shared/model/ops";
import { audioSegments } from "../engine/exporter";
import { clipEnd, fpsRational, timecode } from "edit-shared/model/time";
import type { MediaItem, Project } from "edit-shared/model/project";

function media(id: string, kind: MediaItem["kind"], duration: number, hasAudio = kind !== "image"): MediaItem {
  return {
    id,
    name: id,
    path: `C:\\${id}`,
    kind,
    duration,
    width: 1920,
    height: 1080,
    fps: 30,
    hasVideo: kind !== "audio",
    hasAudio,
    size: 1,
    status: "ready",
  };
}

function setup() {
  const p: Project = newProject();
  const vid = media("vid", "video", 10);
  const img = media("img", "image", 0);
  const mus = media("mus", "audio", 20);
  p.media.push(vid, img, mus);
  const [v1, v2] = tracksOf(p, "video");
  const [a1, a2] = tracksOf(p, "audio");
  return { p, vid, img, mus, v1, v2, a1, a2 };
}

const onTrack = (p: Project, trackId: string) =>
  p.clips.filter((c) => c.trackId === trackId).sort((a, b) => a.start - b.start);

describe("insertMedia", () => {
  it("links video with its audio on the matching track", () => {
    const { p, vid, v1, a1 } = setup();
    const ids = insertMedia(p, vid, v1.id, 2);
    expect(ids).toHaveLength(2);
    const [v, a] = ids.map((id) => p.clips.find((c) => c.id === id)!);
    expect(v.trackId).toBe(v1.id);
    expect(a.trackId).toBe(a1.id);
    expect(v.linkId).toBeDefined();
    expect(v.linkId).toBe(a.linkId);
    expect(clipEnd(v)).toBe(12);
  });

  it("creates the audio track a higher video track needs", () => {
    const { p, vid } = setup();
    const v3 = { ...tracksOf(p, "video")[0], id: "v3", name: "V3" };
    p.tracks.push(v3);
    insertMedia(p, vid, "v3", 0);
    expect(tracksOf(p, "audio")).toHaveLength(3);
  });

  it("rejects media on the wrong kind of track", () => {
    const { p, mus, vid, v1, a1 } = setup();
    expect(insertMedia(p, mus, v1.id, 0)).toEqual([]);
    expect(insertMedia(p, vid, a1.id, 0)).toEqual([]);
  });

  it("gives stills a default length", () => {
    const { p, img, v1 } = setup();
    insertMedia(p, img, v1.id, 0);
    expect(clipEnd(p.clips[0])).toBe(5);
  });
});

describe("clearRange (overwrite)", () => {
  it("splits a clip that spans the range", () => {
    const { p, mus, a2 } = setup();
    insertMedia(p, mus, a2.id, 0);
    clearRange(p, a2.id, 5, 8, new Set());
    const clips = onTrack(p, a2.id);
    expect(clips.map((c) => [c.start, c.in, c.out])).toEqual([
      [0, 0, 5],
      [8, 8, 20],
    ]);
  });

  it("trims overlapping heads and tails, removes covered clips", () => {
    const { p, img, v2 } = setup();
    insertMedia(p, img, v2.id, 0); // 0-5
    insertMedia(p, img, v2.id, 6); // 6-11
    insertMedia(p, img, v2.id, 12); // 12-17
    clearRange(p, v2.id, 4, 13, new Set());
    const clips = onTrack(p, v2.id);
    expect(clips.map((c) => [c.start, clipEnd(c)])).toEqual([
      [0, 4],
      [13, 17],
    ]);
  });
});

describe("move", () => {
  it("moves linked clips together and overwrites on drop", () => {
    const { p, vid, img, v1, a1 } = setup();
    insertMedia(p, img, v1.id, 0); // 0-5 on V1
    const ids = insertMedia(p, vid, v1.id, 10);
    const sel = expandLinked(p, [ids[0]]);
    const originals = new Map([...sel].map((id) => {
      const c = p.clips.find((x) => x.id === id)!;
      return [id, { start: c.start, trackId: c.trackId }];
    }));
    moveClips(p, originals, -7, 0, "video"); // to 3-13: overlaps the still
    settleClips(p, sel);
    const v = onTrack(p, v1.id);
    expect(v.map((c) => [c.mediaId, c.start, clipEnd(c)])).toEqual([
      ["img", 0, 3],
      ["vid", 3, 13],
    ]);
    expect(onTrack(p, a1.id)[0].start).toBe(3);
  });

  it("clamps moves before zero and beyond the last track", () => {
    const { p, img, v1, v2 } = setup();
    const [id] = insertMedia(p, img, v1.id, 2);
    const originals = new Map([[id, { start: 2, trackId: v1.id }]]);
    moveClips(p, originals, -10, 5, "video");
    const c = p.clips.find((x) => x.id === id)!;
    expect(c.start).toBe(0);
    expect(c.trackId).toBe(v2.id);
  });
});

describe("trim", () => {
  it("cannot extend footage past its source", () => {
    const { p, vid, v1 } = setup();
    const ids = insertMedia(p, vid, v1.id, 0);
    const originals = new Map(ids.map((id) => [id, { start: 0, in: 0, out: 10 }]));
    trimClips(p, originals, "right", 5, 1 / 30);
    expect(p.clips.every((c) => c.out === 10)).toBe(true);
    trimClips(p, originals, "left", 3, 1 / 30);
    expect(p.clips.every((c) => c.start === 3 && c.in === 3)).toBe(true);
  });

  it("stops at the neighbouring clip", () => {
    const { p, img, v1 } = setup();
    const [a] = insertMedia(p, img, v1.id, 0); // 0-5
    insertMedia(p, img, v1.id, 7); // 7-12
    trimClips(p, new Map([[a, { start: 0, in: 0, out: 5 }]]), "right", 10, 1 / 30);
    expect(clipEnd(p.clips.find((c) => c.id === a)!)).toBe(7);
  });

  it("lets stills grow from the left without a source limit", () => {
    const { p, img, v1 } = setup();
    const [a] = insertMedia(p, img, v1.id, 4);
    trimClips(p, new Map([[a, { start: 4, in: 0, out: 5 }]]), "left", -3, 1 / 30);
    const c = p.clips.find((x) => x.id === a)!;
    expect([c.start, clipEnd(c)]).toEqual([1, 9]);
  });
});

describe("split and delete", () => {
  it("splits linked clips into two linked pairs", () => {
    const { p, vid, v1 } = setup();
    insertMedia(p, vid, v1.id, 0);
    const created = splitClips(p, 4);
    expect(created).toHaveLength(2);
    const right = created.map((id) => p.clips.find((c) => c.id === id)!);
    expect(right[0].linkId).toBe(right[1].linkId);
    expect(right.every((c) => c.start === 4 && c.in === 4)).toBe(true);
    expect(p.clips.filter((c) => c.out === 4)).toHaveLength(2);
  });

  it("ripple delete closes the gap", () => {
    const { p, img, v1 } = setup();
    const [a] = insertMedia(p, img, v1.id, 0);
    insertMedia(p, img, v1.id, 5);
    deleteClips(p, new Set([a]), true);
    expect(p.clips.map((c) => c.start)).toEqual([0]);
  });

  it("skips clips on locked tracks", () => {
    const { p, img, v1 } = setup();
    const [a] = insertMedia(p, img, v1.id, 0);
    v1.locked = true;
    deleteClips(p, new Set([a]), false);
    expect(p.clips).toHaveLength(1);
  });
});

describe("time helpers", () => {
  it("formats timecode and NTSC rationals", () => {
    expect(timecode(61.5, 30)).toBe("00:01:01:15");
    expect(fpsRational(29.97)).toEqual([30000, 1001]);
    expect(fpsRational(25)).toEqual([25, 1]);
  });
});

const origins = (p: Project, ids: Iterable<string>) => {
  const set = new Set(ids);
  return new Map<string, TrimOrigin>(p.clips.filter((c) => set.has(c.id)).map((c) => [c.id, { start: c.start, in: c.in, out: c.out }]));
};

describe("ripple trim", () => {
  it("shortening a tail pulls later clips left on linked tracks", () => {
    const { p, vid, img, v1, a1 } = setup();
    const ids = insertMedia(p, vid, v1.id, 0); // 0-10 + audio
    insertMedia(p, img, v1.id, 10); // 10-15
    const set = expandLinked(p, ids);
    const followers = rippleFollowers(p, set);
    rippleTrim(p, origins(p, set), "right", -4, 1 / 30, followers);
    expect(onTrack(p, v1.id).map((c) => [c.start, clipEnd(c)])).toEqual([
      [0, 6],
      [6, 11],
    ]);
    expect(clipEnd(onTrack(p, a1.id)[0])).toBe(6);
  });

  it("trimming a head keeps the start and shifts the rest", () => {
    const { p, img, mus, a2 } = setup();
    const [m] = insertMedia(p, mus, a2.id, 0); // 0-20
    void img;
    const after = { ...p.clips[0], id: "after", start: 20 };
    p.clips.push(after);
    rippleTrim(p, origins(p, [m]), "left", 5, 1 / 30, rippleFollowers(p, new Set([m])));
    const c = p.clips.find((x) => x.id === m)!;
    expect([c.start, c.in, c.out]).toEqual([0, 5, 20]);
    expect(p.clips.find((x) => x.id === "after")!.start).toBe(15);
  });

  it("cannot extend past the source", () => {
    const { p, vid, v1 } = setup();
    const ids = insertMedia(p, vid, v1.id, 0);
    rippleTrim(p, origins(p, ids), "right", 3, 1 / 30, new Map());
    expect(p.clips.every((c) => c.out === 10)).toBe(true);
  });
});

describe("roll and slip", () => {
  it("rolls the cut between two clips, including linked tracks", () => {
    const { p, vid, v1, a1 } = setup();
    const left = insertMedia(p, vid, v1.id, 0);
    const right = insertMedia(p, vid, v1.id, 10);
    // Make room to roll right: shorten the left clip's source first.
    for (const id of left) p.clips.find((c) => c.id === id)!.out = 8;
    for (const id of right) p.clips.find((c) => c.id === id)!.start = 8;
    const pairs = findRollPairs(p, left[0], "right")!;
    expect(pairs).toHaveLength(2);
    rollEdit(p, pairs, origins(p, [...left, ...right]), 1, 1 / 30);
    for (const track of [v1.id, a1.id]) {
      const [l, r] = onTrack(p, track);
      expect(clipEnd(l)).toBe(9);
      expect([r.start, r.in, clipEnd(r)]).toEqual([9, 1, 18]);
    }
  });

  it("returns null when nothing touches the edge", () => {
    const { p, img, v1 } = setup();
    const [a] = insertMedia(p, img, v1.id, 0);
    expect(findRollPairs(p, a, "right")).toBeNull();
  });

  it("slips the source within its limits", () => {
    const { p, vid, v1 } = setup();
    const ids = insertMedia(p, vid, v1.id, 0);
    for (const id of ids) {
      const c = p.clips.find((x) => x.id === id)!;
      c.in = 2;
      c.out = 6;
    }
    slipClips(p, origins(p, ids), 10);
    expect(p.clips.every((c) => c.in === 6 && c.out === 10 && c.start === 0)).toBe(true);
  });
});

describe("insert, gaps and paste", () => {
  it("insert edit pushes later material on its tracks and those set to move together", () => {
    const { p, vid, img, mus, v1, a2 } = setup();
    insertMedia(p, mus, a2.id, 0); // 0-20 on A2
    insertMedia(p, img, v1.id, 0); // 0-5 on V1
    a2.sync = true;
    insertMedia(p, vid, v1.id, 2, "insert");
    const v = onTrack(p, v1.id);
    expect(v.map((c) => [c.mediaId, c.start, clipEnd(c)])).toEqual([
      ["img", 0, 2],
      ["vid", 2, 12],
      ["img", 12, 15],
    ]);
    // The music was split at 2 and its tail moved by the inserted length.
    expect(onTrack(p, a2.id).map((c) => [c.start, c.in])).toEqual([
      [0, 0],
      [12, 2],
    ]);
  });

  it("finds and closes a gap", () => {
    const { p, img, v1 } = setup();
    insertMedia(p, img, v1.id, 0);
    insertMedia(p, img, v1.id, 8);
    expect(gapAt(p, v1.id, 6)).toEqual({ from: 5, to: 8 });
    expect(gapAt(p, v1.id, 2)).toBeNull();
    expect(closeGap(p, v1.id, 6)).toBe(true);
    expect(onTrack(p, v1.id).map((c) => c.start)).toEqual([0, 5]);
  });

  it("pastes copies with fresh links, overwriting the target", () => {
    const { p, vid, img, v1 } = setup();
    const ids = insertMedia(p, vid, v1.id, 0);
    insertMedia(p, img, v1.id, 20); // 20-25
    const copied = structuredClone(p.clips.filter((c) => ids.includes(c.id)));
    const pasted = pasteClips(p, copied, 18);
    expect(pasted).toHaveLength(2);
    const [a, b] = pasted.map((id) => p.clips.find((c) => c.id === id)!);
    expect(a.linkId).toBe(b.linkId);
    expect(a.linkId).not.toBe(copied[0].linkId);
    expect(onTrack(p, v1.id).map((c) => [c.start, clipEnd(c)])).toEqual([
      [0, 10],
      [18, 28],
    ]);
  });

  it("links and unlinks", () => {
    const { p, img, mus, v1, a2 } = setup();
    const [a] = insertMedia(p, img, v1.id, 0);
    const [b] = insertMedia(p, mus, a2.id, 0);
    setLinked(p, new Set([a, b]), true);
    expect(expandLinked(p, [a])).toEqual(new Set([a, b]));
    setLinked(p, new Set([a, b]), false);
    expect(expandLinked(p, [a])).toEqual(new Set([a]));
  });
});

describe("marks and render range", () => {
  it("open-ended marks fall back to timeline bounds", () => {
    const { p, img, v1 } = setup();
    insertMedia(p, img, v1.id, 0);
    expect(markedRange(p)).toBeNull();
    p.markIn = 2;
    expect(markedRange(p)).toEqual({ from: 2, to: 5 });
    p.markOut = 1;
    expect(markedRange(p)).toBeNull();
  });

  it("clips audio segments to the range", () => {
    const { p, mus, vid, v1, a2 } = setup();
    insertMedia(p, mus, a2.id, 1); // 1-21
    const [, audio] = insertMedia(p, vid, v1.id, 0); // linked audio 0-10 on A1
    p.clips.find((c) => c.id === audio)!.disabled = true;
    expect(audioSegments(p, 5, 8)).toMatchObject([{ path: mus.path, sourceIn: 4, duration: 3, start: 0, volume: 1, bus: 1 }]);
  });
});

describe("push aside (Rozsuwaj)", () => {
  const spans = (p: Project, trackId: string) => onTrack(p, trackId).map((c) => [c.mediaId, c.start, clipEnd(c)]);

  it("splits the clip the new one starts in and moves its rest, and what joins it, along", () => {
    const { p, vid, img, mus, v1, a1, a2 } = setup();
    insertMedia(p, vid, v1.id, 0); // V1 + linked A1: 0–10
    insertMedia(p, img, v1.id, 10); // joined to it: 10–15
    insertMedia(p, img, v1.id, 20); // after a 5 s gap: 20–25
    insertMedia(p, mus, a2.id, 3); // another track, not linked: stays
    insertMedia(p, img, v1.id, 4, "push"); // 5 s still dropped at 4 s
    expect(spans(p, v1.id)).toEqual([
      ["vid", 0, 4],
      ["img", 4, 9],
      ["vid", 9, 15],
      ["img", 15, 20],
      ["img", 20, 25], // the gap took the push
    ]);
    // The linked sound was split and moved with its picture.
    expect(spans(p, a1.id)).toEqual([
      ["vid", 0, 4],
      ["vid", 9, 15],
    ]);
    expect(spans(p, a2.id)).toEqual([["mus", 3, 23]]);
    // The moved halves are still a linked pair.
    const [, right] = onTrack(p, v1.id).filter((c) => c.mediaId === "vid");
    const [, rightA] = onTrack(p, a1.id);
    expect(right.linkId).toBeTruthy();
    expect(rightA.linkId).toBe(right.linkId);
  });

  it("pushes a gap's neighbour only as far as needed, and inserts video with its sound", () => {
    const { p, vid, img, mus, v1, a1 } = setup();
    insertMedia(p, img, v1.id, 0); // 0–5
    insertMedia(p, img, v1.id, 8); // 8–13
    insertMedia(p, mus, a1.id, 12); // A1 12–32
    insertMedia(p, vid, v1.id, 5, "push"); // 10 s with sound into the 3 s gap
    expect(spans(p, v1.id)).toEqual([
      ["img", 0, 5],
      ["vid", 5, 15],
      ["img", 15, 20],
    ]);
    // Its sound on A1 pushed the music too.
    expect(spans(p, a1.id)).toEqual([
      ["vid", 5, 15],
      ["mus", 15, 35],
    ]);
  });

  it("overwrites as before when off", () => {
    const { p, vid, img, v1 } = setup();
    insertMedia(p, vid, v1.id, 0);
    insertMedia(p, img, v1.id, 4);
    expect(spans(p, v1.id)).toEqual([
      ["vid", 0, 4],
      ["img", 4, 9],
      ["vid", 9, 10],
    ]);
  });
});

describe("tracks that move together, insert and replace", () => {
  const spans = (p: Project, trackId: string) => onTrack(p, trackId).map((c) => [c.mediaId, c.start, clipEnd(c)]);

  it("a pushed track takes tracks set to move together along, split at the insertion point", () => {
    const { p, vid, img, mus, v1, v2, a2 } = setup();
    insertMedia(p, img, v1.id, 0); // 0–5
    insertMedia(p, img, v1.id, 5); // 5–10
    insertMedia(p, img, v2.id, 3); // title-like overlay 3–8 on V2
    insertMedia(p, mus, a2.id, 0); // music, left alone
    v2.sync = true;
    insertMedia(p, vid, v1.id, 5, "push"); // 10 s between the stills
    expect(spans(p, v1.id)).toEqual([
      ["img", 0, 5],
      ["vid", 5, 15],
      ["img", 15, 20],
    ]);
    expect(spans(p, v2.id)).toEqual([
      ["img", 3, 5],
      ["img", 15, 18],
    ]);
    expect(spans(p, a2.id)).toEqual([["mus", 0, 20]]);
  });

  it("insert moves everything after the insertion point by the full length, even across a gap", () => {
    const { p, img, v1 } = setup();
    insertMedia(p, img, v1.id, 0); // 0–5
    insertMedia(p, img, v1.id, 20); // 20–25
    insertMedia(p, img, v1.id, 2, "insert");
    expect(spans(p, v1.id)).toEqual([
      ["img", 0, 2],
      ["img", 2, 7],
      ["img", 7, 10],
      ["img", 25, 30],
    ]);
  });

  it("replace keeps place and length, and the linked sound follows the new media", () => {
    const { p, vid, img, v1, a1 } = setup();
    const [v] = insertMedia(p, vid, v1.id, 4);
    const c = p.clips.find((x) => x.id === v)!;
    c.in = 2;
    c.out = 8;
    p.clips.find((x) => x.trackId === a1.id)!.out = 8;
    const vid2 = { ...vid, id: "vid2", name: "vid2", duration: 3 };
    p.media.push(vid2);
    replaceClipMedia(p, v, vid2);
    expect([c.mediaId, c.start, c.in, c.out]).toEqual(["vid2", 4, 0, 3]); // only 3 s of footage
    expect(onTrack(p, a1.id).map((x) => x.mediaId)).toEqual(["vid2"]);
    replaceClipMedia(p, v, img);
    expect([c.mediaId, c.out - c.in]).toEqual(["img", 3]);
    expect(onTrack(p, a1.id)).toEqual([]); // a still has no sound
    expect(c.linkId).toBeUndefined();
  });
});

describe("clip speed", () => {
  it("keeps the same footage, changes the length and ripples what follows", () => {
    const { p, vid, img, v1, a1 } = setup();
    const [v] = insertMedia(p, vid, v1.id, 0); // 0–10 with sound
    insertMedia(p, img, v1.id, 10); // 10–15
    const c = p.clips.find((x) => x.id === v)!;
    c.in = 2;
    c.out = 8; // 6 s of footage, 2–8 s of the file
    c.fadeIn = 1;
    c.keyframes = { opacity: [{ t: 4, v: 0, ease: "linear" }] };
    p.clips.find((x) => x.trackId === a1.id)!.out = 8;
    p.clips.find((x) => x.trackId === a1.id)!.in = 2;
    p.clips.find((x) => x.mediaId === "img")!.start = 6;
    setClipSpeed(p, [v], 2);
    expect([c.start, clipEnd(c), c.speed]).toEqual([0, 3, 2]);
    // Same seconds of the file.
    expect([c.in * 2, c.out * 2]).toEqual([2, 8]);
    expect(c.fadeIn).toBe(0.5);
    expect(c.keyframes!.opacity![0].t).toBe(2);
    // The linked sound follows, and the still moved up to the new end.
    const a = onTrack(p, a1.id)[0];
    expect([a.speed, clipEnd(a)]).toEqual([2, 3]);
    expect(onTrack(p, v1.id).map((x) => [x.mediaId, x.start])).toEqual([
      ["vid", 0],
      ["img", 3],
    ]);
    // Back to normal speed restores the original.
    setClipSpeed(p, [v], 1);
    expect([c.in, c.out, c.speed]).toEqual([2, 8, undefined]);
  });

  it("limits trims to the footage at the clip's speed", () => {
    const { p, vid, v1 } = setup();
    const [v] = insertMedia(p, vid, v1.id, 0); // 10 s file
    setClipSpeed(p, [v], 2); // now 5 s long
    const c = p.clips.find((x) => x.id === v)!;
    trimClips(p, new Map([[v, { start: c.start, in: c.in, out: c.out }]]), "right", 3, 1 / 30);
    expect(clipEnd(c)).toBeCloseTo(5); // no more footage
  });
});
