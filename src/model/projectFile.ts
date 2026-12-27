// .vproj files: the whole project as JSON, with validation on the way in.
import type { Project } from "edit-shared/model/project";
import { cleanFolders } from "./folders";

export const PROJECT_EXT = "vproj";

export class ProjectFileError extends Error {}

export function serializeProject(p: Project): string {
  return JSON.stringify(p, null, 2);
}

/**
 * Parses and validates a project file. Media that was still importing or being
 * optimised when it was saved is marked for re-checking.
 */
export function parseProject(text: string): Project {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ProjectFileError("not JSON");
  }
  // Recovery copies (autosave history) wrap the project with when and where it was saved.
  const wrapped = data as { project?: Project } | null;
  const p = (wrapped && typeof wrapped === "object" && wrapped.project && !("clips" in wrapped) ? wrapped.project : data) as Project;
  if (!p || typeof p !== "object" || p.version !== 1 || !Array.isArray(p.clips) || !Array.isArray(p.tracks) || !p.settings) {
    throw new ProjectFileError("not a VideoEdit project");
  }
  p.media = Array.isArray(p.media) ? p.media : [];
  if (p.folders !== undefined) p.folders = cleanFolders(p.folders);
  for (const m of p.media) {
    if (m.status === "importing" || m.status === "optimizing") m.status = "importing";
  }
  return p;
}
