import { describe, expect, it } from "vitest";
import { addTrack, insertMedia, newProject, tracksOf } from "edit-shared/model/ops";
import type { MediaItem } from "edit-shared/model/project";
import { placeTake, shortNames, takeOf, voiceTrack } from "./voiceover";

const wav = (id: string, duration = 10) => ({ id, name: `${id}.wav`, path: `/x/${id}.wav`, kind: "audio", duration, width: 0, height: 0, hasAudio: true, size: 1, status: "ready" }) as unknown as MediaItem;

describe("voiceover placement", () => {
  it("trims the count-in off and starts where recording began", () => {
    // The microphone opened 3.2 s before playback reached 5 s.
    const take = takeOf(1.8, 5, 9, 7.5)!;
    expect(take.start).toBe(5);
    expect(take.in).toBeCloseTo(3.2);
    expect(take.out).toBeCloseTo(7.2);
  });

  it("starts later when the file does, and ends where it ends", () => {
    expect(takeOf(5.1, 5, 9, 2)).toEqual({ in: 0, out: 2, start: 5.1 });
    expect(takeOf(5, 5, 5.01, 2)).toBeNull();
  });

  it("aims at the active audio track, else at a free one", () => {
    const p = newProject();
    const [a1] = tracksOf(p, "audio");
    const a2 = tracksOf(p, "audio")[1] ?? addTrack(p, "audio");
    p.media.push(wav("m"));
    insertMedia(p, p.media[0], a1.id, 0);
    expect(voiceTrack(p, a1.id, 10)?.id).toBe(a1.id);
    // A clip lies right there: recording shows on the track it will end up on.
    expect(voiceTrack(p, a1.id, 2)?.id).toBe(a2.id);
    expect(voiceTrack(p, null, 2)?.id).toBe(a2.id);
    expect(voiceTrack(p, null, 20)?.id).toBe(a1.id);
    a2.locked = true;
    expect(voiceTrack(p, a2.id, 2)).toBeUndefined();
  });

  it("keeps to the track when a take only touches the one before", () => {
    // As it happened: the first take ended 31 ms after the playhead the second started from.
    const p = newProject();
    const [a1, a2] = [tracksOf(p, "audio")[0], tracksOf(p, "audio")[1] ?? addTrack(p, "audio")];
    p.media.push(wav("one", 20), wav("two", 20));
    const first = placeTake(p, p.media[0], a2.id, { in: 3, out: 17.5725, start: 37.7917 })!;
    expect(voiceTrack(p, a2.id, 52.3333)?.id).toBe(a2.id);
    const second = placeTake(p, p.media[1], a2.id, { in: 3, out: 16, start: 52.3333 })!;
    const [a, b] = [first, second].map((id) => p.clips.find((c) => c.id === id)!);
    expect([a.trackId, b.trackId]).toEqual([a2.id, a2.id]);
    expect(p.clips.some((c) => c.trackId === a1.id)).toBe(false);
    expect(a.out).toBe(17.5725);
    expect(b.start).toBeCloseTo(52.3642);
    // The voice stays where it was spoken.
    expect(b.start - b.in).toBeCloseTo(49.3333);
    expect(b.start + b.out - b.in).toBeCloseTo(65.3333);
  });

  it("never touches clips already there", () => {
    const p = newProject();
    const [a1] = tracksOf(p, "audio");
    p.media.push(wav("music"), wav("voice"));
    const [music] = insertMedia(p, p.media[0], a1.id, 4);
    const before = structuredClone(p.clips.find((c) => c.id === music));
    const id = placeTake(p, p.media[1], a1.id, { in: 3, out: 6, start: 2 })!;
    const clip = p.clips.find((c) => c.id === id)!;
    expect(clip.trackId).not.toBe(a1.id);
    expect([clip.start, clip.in, clip.out]).toEqual([2, 3, 6]);
    expect(p.clips.find((c) => c.id === music)).toEqual(before);
    const fits = placeTake(p, p.media[1], a1.id, { in: 3, out: 5, start: 2 })!;
    expect(p.clips.find((c) => c.id === fits)!.trackId).toBe(a1.id);
  });
});

it("shortens microphone names to what tells them apart", () => {
  const names = (...n: string[]) => shortNames(n.map((name) => ({ name }))).map((d) => d.name);
  expect(names("Intel Audio Controller Headphones Microphone", "Intel Audio Controller Digital Microphone")).toEqual(["Headphones Microphone", "Digital Microphone"]);
  expect(names("Mic", "Mic Pro")).toEqual(["Mic", "Mic Pro"]);
  expect(names("USB Mic")).toEqual(["USB Mic"]);
});
