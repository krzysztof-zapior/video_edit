import { describe, expect, it } from "vitest";
import { addNote, allNotes, deleteNote, duplicateClips, findNote, mediaMatches, newNote, noteForClipAt, notesOnClip, searchNotes, updateNote } from "./notes";
import { insertMedia, newProject, splitClips, tracksOf } from "edit-shared/model/ops";
import { clipEnd } from "edit-shared/model/time";
import type { MediaItem, Project } from "edit-shared/model/project";

function setup() {
  const p: Project = newProject();
  const m: MediaItem = {
    id: "snd",
    name: "sound123123.mp3",
    path: "sound123123.mp3",
    kind: "audio",
    duration: 20,
    width: 0,
    height: 0,
    fps: 0,
    hasVideo: false,
    hasAudio: true,
    size: 1,
    status: "ready",
  };
  p.media.push(m);
  const a1 = tracksOf(p, "audio")[0];
  const [id] = insertMedia(p, m, a1.id, 10);
  const clip = p.clips.find((c) => c.id === id)!;
  clip.in = 5;
  clip.out = 15; // shows source 5–15 at timeline 10–20
  return { p, m, clip };
}

describe("notes", () => {
  it("anchor clip notes to source time so they move and split with the clip", () => {
    const { p, clip } = setup();
    addNote(p, "clip", clip.id, noteForClipAt(p, clip, 12, "o cyrklu"));
    expect(notesOnClip(p, clip)[0]).toMatchObject({ time: 12, offset: 2 });
    clip.start = 30;
    expect(notesOnClip(p, clip)[0].time).toBe(32);
    splitClips(p, 31);
    const right = p.clips.find((c) => c.id !== clip.id)!;
    expect(notesOnClip(p, clip)).toHaveLength(0);
    expect(notesOnClip(p, right).map((n) => n.time)).toEqual([32]);
  });

  it("show media notes on every clip that uses that part of the file", () => {
    const { p, m, clip } = setup();
    addNote(p, "media", m.id, newNote(7, "brawa"));
    addNote(p, "media", m.id, newNote(18, "poza klipem"));
    expect(notesOnClip(p, clip).map((n) => n.note.title)).toEqual(["brawa"]);
    const entries = allNotes(p);
    expect(entries.find((e) => e.note.title === "brawa")?.time).toBe(12);
    // A media note no clip shows is still listed, without a timeline time.
    expect(entries.find((e) => e.note.title === "poza klipem")?.time).toBeNull();
  });

  it("use the in/out marks as the span when they lie on the clip", () => {
    const { p, clip } = setup();
    p.markIn = 11;
    p.markOut = 14;
    expect(noteForClipAt(p, clip, 12, "kłótnia")).toMatchObject({ t: 6, duration: 3 });
  });

  it("are edited, searched and deleted in any owner", () => {
    const { p, m, clip } = setup();
    const ref = addNote(p, "clip", clip.id, newNote(6, "Lektor"))!;
    addNote(p, "timeline", "", newNote(3, "Intro"));
    m.description = "Dźwięk cyrkla na papierze";
    updateNote(p, ref, { text: "wstęp, ujęcie z góry" });
    expect(findNote(p, ref)?.text).toBe("wstęp, ujęcie z góry");
    expect(searchNotes(allNotes(p), "UJECIE gor").map((e) => e.note.title)).toEqual(["Lektor"]);
    expect(searchNotes(allNotes(p), "cyrkla").length).toBeGreaterThan(0);
    expect(mediaMatches(m, "cyrkl")).toBe(true);
    deleteNote(p, ref);
    expect(findNote(p, ref)).toBeUndefined();
  });

  it("never change media notes in place (undo snapshots share media)", () => {
    const { p, m } = setup();
    const before = m.notes;
    addNote(p, "media", m.id, newNote(1, "x"));
    expect(p.media.find((x) => x.id === m.id)!.notes).toHaveLength(1);
    expect(m.notes).toBe(before);
  });
});

describe("duplicate", () => {
  it("places copies right after the selection", () => {
    const { p, clip } = setup();
    const [copy] = duplicateClips(p, [clip.id]);
    const c = p.clips.find((x) => x.id === copy)!;
    expect(c.start).toBe(clipEnd(clip));
    expect([c.in, c.out]).toEqual([clip.in, clip.out]);
  });
});
