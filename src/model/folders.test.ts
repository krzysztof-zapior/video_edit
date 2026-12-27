import { describe, expect, it } from "vitest";
import type { MediaItem, Project } from "edit-shared/model/project";
import { addFolder, cleanFolders, filesInside, folderContents, folderLabel, folderOrTop, foldersIn, moveFolder, moveMedia, removeFolder, renameFolder } from "./folders";

const library = () => ({ media: ["a", "b", "c"].map((id) => ({ id, name: id }) as MediaItem) }) as Pick<Project, "media" | "folders">;

describe("library folders", () => {
  it("nest, hold files and are counted with their subfolders", () => {
    const p = library();
    const shoot = addFolder(p, "Shoot", null);
    const day = addFolder(p, "Day 1", shoot);
    moveMedia(p, ["a"], shoot);
    moveMedia(p, ["b"], day);
    expect(foldersIn(p, null).map((f) => f.id)).toEqual([shoot]);
    expect(foldersIn(p, shoot).map((f) => f.id)).toEqual([day]);
    expect(folderLabel(p, day)).toBe("Shoot › Day 1");
    expect(filesInside(p, shoot)).toBe(2);
    renameFolder(p, day, "  ");
    expect(folderLabel(p, day)).toBe("Shoot › Day 1");
  });

  it("cannot be put into themselves or their own subfolders", () => {
    const p = library();
    const a = addFolder(p, "A", null);
    const b = addFolder(p, "B", a);
    expect(moveFolder(p, a, a)).toBe(false);
    expect(moveFolder(p, a, b)).toBe(false);
    expect(moveFolder(p, b, null)).toBe(true);
    expect(foldersIn(p, null)).toHaveLength(2);
  });

  it("when removed, leave what was in them one level up", () => {
    const p = library();
    const a = addFolder(p, "A", null);
    const b = addFolder(p, "B", a);
    const c = addFolder(p, "C", b);
    moveMedia(p, ["a"], b);
    removeFolder(p, b);
    expect(p.media).toHaveLength(3);
    expect(p.media[0].folderId).toBe(a);
    expect(foldersIn(p, a).map((f) => f.id)).toEqual([c]);
    removeFolder(p, a);
    expect(folderOrTop(p, p.media[0].folderId)).toBeNull();
  });

  it("list everything inside, however deep", () => {
    const p = library();
    const a = addFolder(p, "A", null);
    const b = addFolder(p, "B", a);
    addFolder(p, "Other", null);
    moveMedia(p, ["a"], a);
    moveMedia(p, ["b"], b);
    expect(folderContents(p, a)).toEqual({ folders: [a, b], media: ["a", "b"] });
    expect(folderContents(p, b)).toEqual({ folders: [b], media: ["b"] });
  });

  it("read from a damaged file never form a loop", () => {
    const folders = cleanFolders([{ id: "x", name: "X", parentId: "y" }, { id: "y", name: "Y", parentId: "x" }, { id: 5 }, null])!;
    expect(folders).toHaveLength(2);
    expect(foldersIn({ media: [], folders }, null)).toHaveLength(1);
    expect(cleanFolders(undefined)).toBeUndefined();
  });
});
