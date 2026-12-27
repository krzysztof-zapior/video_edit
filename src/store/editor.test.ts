import { beforeEach, describe, expect, it } from "vitest";
import { insertMedia, newProject, tracksOf } from "edit-shared/model/ops";
import type { MediaItem } from "edit-shared/model/project";
import { addNote, deleteNote, findNote } from "../model/notes";
import { useEditor } from "./editor";

const st = useEditor.getState;
const file = (id: string) => ({ id, name: `${id}.mp4`, path: `/x/${id}.mp4`, kind: "video", duration: 5, width: 1920, height: 1080, hasAudio: false, size: 1, status: "ready" }) as unknown as MediaItem;

describe("removing files from the library", () => {
  beforeEach(() => {
    st().loadProject(newProject(), null);
    st().addMedia(file("used"));
    st().addMedia(file("spare"));
    st().edit((d) => void insertMedia(d, d.media[0], tracksOf(d, "video")[0].id, 0));
  });

  it("takes an unused file out without touching the timeline or its history", () => {
    st().selectMedia("spare");
    const steps = st().past.length;
    st().removeMedia(new Set(["spare"]));
    expect(st().project.media.map((m) => m.id)).toEqual(["used"]);
    expect(st().project.clips).toHaveLength(1);
    expect(st().past).toHaveLength(steps);
    expect(st().selectedMediaId).toBeNull();
  });

  it("takes a used file out along with its clips; undo brings back both", () => {
    st().removeMedia(new Set(["used"]));
    expect(st().project.media.map((m) => m.id)).toEqual(["spare"]);
    expect(st().project.clips).toHaveLength(0);
    st().undo();
    expect(st().project.clips).toHaveLength(1);
    expect(st().project.media.map((m) => m.id).sort()).toEqual(["spare", "used"]);
    st().redo();
    expect(st().project.clips).toHaveLength(0);
  });
});

describe("undoing notes", () => {
  const note = (id: string) => ({ id, t: 1, duration: 0, title: id, text: "", color: "yellow" }) as const;
  beforeEach(() => {
    st().loadProject(newProject(), null);
    st().addMedia(file("m"));
    st().edit((d) => void insertMedia(d, d.media[0], tracksOf(d, "video")[0].id, 0));
  });
  const refs = () =>
    [
      { owner: "clip", ownerId: st().project.clips[0].id, noteId: "n" },
      { owner: "media", ownerId: "m", noteId: "n" },
      { owner: "timeline", ownerId: "", noteId: "n" },
    ] as const;

  it("brings back a deleted note of every kind", () => {
    for (const ref of refs()) {
      st().edit((p) => void addNote(p, ref.owner, ref.ownerId, note("n")));
      st().edit((p) => deleteNote(p, ref));
      expect(findNote(st().project, ref)).toBeUndefined();
      st().undo();
      expect(findNote(st().project, ref)?.title).toBe("n");
      st().redo();
      expect(findNote(st().project, ref)).toBeUndefined();
    }
  });

  it("leaves files imported in the meantime, and their other details, alone", () => {
    st().edit((p) => void addNote(p, "media", "m", note("n")));
    st().addMedia(file("later"));
    st().updateMedia("m", { description: "new" });
    st().undo();
    expect(st().project.media.map((m) => m.id)).toEqual(["m", "later"]);
    expect(st().project.media[0].description).toBe("new");
    expect(st().project.media[0].notes ?? []).toEqual([]);
  });
});
