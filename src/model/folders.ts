// Folders of the media library. They only sort the list: files on disk and clips are not touched.
// Arrays are replaced, never changed in place (the store shares them between project versions).
import { uid } from "edit-shared/id";
import type { MediaFolder, Project } from "edit-shared/model/project";

type Library = Pick<Project, "media" | "folders">;

/** The folder with this id, or null for the top level (also when the folder is gone). */
export const folderOrTop = (p: Library, id: string | null | undefined): string | null => (id && p.folders?.some((f) => f.id === id) ? id : null);

export const foldersIn = (p: Library, parent: string | null): MediaFolder[] =>
  (p.folders ?? []).filter((f) => folderOrTop(p, f.parentId) === parent).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

/** From the top-level folder down to `id` itself. */
export function folderPath(p: Library, id: string | null): MediaFolder[] {
  const path: MediaFolder[] = [];
  for (let f = p.folders?.find((x) => x.id === id); f && !path.includes(f); f = p.folders?.find((x) => x.id === f!.parentId)) path.unshift(f);
  return path;
}

export const folderLabel = (p: Library, id: string | null) => folderPath(p, id).map((f) => f.name).join(" › ");

/** How many files are in a folder, its subfolders included. */
export const filesInside = (p: Library, id: string) => folderContents(p, id).media.length;

export function addFolder(p: Library, name: string, parent: string | null): string {
  const id = uid();
  p.folders = [...(p.folders ?? []), { id, name, parentId: parent ?? undefined }];
  return id;
}

export function renameFolder(p: Library, id: string, name: string) {
  if (name.trim()) p.folders = p.folders?.map((f) => (f.id === id ? { ...f, name: name.trim() } : f));
}

export function moveMedia(p: Library, ids: Iterable<string>, folder: string | null) {
  const moved = new Set(ids);
  p.media = p.media.map((m) => (moved.has(m.id) ? { ...m, folderId: folder ?? undefined } : m));
}

/** Puts a folder into another one; not into itself or a folder inside it. */
export function moveFolder(p: Library, id: string, into: string | null): boolean {
  if (folderPath(p, into).some((f) => f.id === id)) return false;
  p.folders = p.folders?.map((f) => (f.id === id ? { ...f, parentId: into ?? undefined } : f));
  return true;
}

/** Removes a folder; the files and folders in it move one level up. */
export function removeFolder(p: Library, id: string) {
  const parent = folderOrTop(p, p.folders?.find((f) => f.id === id)?.parentId) ?? undefined;
  p.media = p.media.map((m) => (m.folderId === id ? { ...m, folderId: parent } : m));
  p.folders = p.folders?.filter((f) => f.id !== id).map((f) => (f.parentId === id ? { ...f, parentId: parent } : f));
}

/** A folder with every folder inside it, and the files in them all. */
export function folderContents(p: Library, id: string) {
  const inside = (f: string | null) => folderPath(p, f).some((x) => x.id === id);
  return {
    folders: (p.folders ?? []).filter((f) => inside(f.id)).map((f) => f.id),
    media: p.media.filter((m) => inside(folderOrTop(p, m.folderId))).map((m) => m.id),
  };
}

/** Folders read from a file: broken entries dropped, a folder inside itself moved to the top. */
export function cleanFolders(raw: unknown): MediaFolder[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  let folders: MediaFolder[] = raw.filter((f) => f && typeof f.id === "string" && typeof f.name === "string");
  for (const { id } of folders) {
    const seen = new Set<string>();
    let up = folders.find((f) => f.id === id)?.parentId;
    while (up && up !== id && !seen.has(up)) {
      seen.add(up);
      up = folders.find((f) => f.id === up)?.parentId;
    }
    if (up === id) folders = folders.map((f) => (f.id === id ? { ...f, parentId: undefined } : f));
  }
  return folders;
}
