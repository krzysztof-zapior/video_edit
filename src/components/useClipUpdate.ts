import { findClip } from "edit-shared/model/ops";
import type { Clip, Project } from "edit-shared/model/project";
import { useEditor } from "../store/editor";

/** Edits one clip: `live` inside a gesture (scrubbing, typing), `commit` as one undo step. */
export function useClipUpdate(clipId: string) {
  const editTransient = useEditor((s) => s.editTransient);
  const edit = useEditor((s) => s.edit);
  const apply = (p: Project, fn: (c: Clip, p: Project) => void) => {
    const c = findClip(p, clipId);
    if (c) fn(c, p);
  };
  return {
    live: (fn: (c: Clip, p: Project) => void) => editTransient((p) => apply(p, fn)),
    commit: (fn: (c: Clip, p: Project) => void) => edit((p) => apply(p, fn)),
  };
}
