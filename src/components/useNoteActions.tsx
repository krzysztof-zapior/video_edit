import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ContextMenu, type MenuState } from "edit-shared/ContextMenu";
import { cmdDeleteNote } from "../lib/commands";
import type { NoteRef } from "../model/notes";

/**
 * What a note does the same wherever it is shown (above a clip, on the ruler, in the list):
 * Delete removes it, Enter or F2 opens it, the right button has both.
 * Spread `on(...)` on the note's button and render `menu` once.
 */
export function useNoteActions() {
  const { t } = useTranslation();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const close = useCallback(() => setMenu(null), []);
  const on = (ref: NoteRef, edit: (el: HTMLElement) => void) => ({
    "data-note": ref.noteId,
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      const remove = e.key === "Delete" || e.key === "Backspace";
      if (!remove && e.key !== "Enter" && e.key !== "F2") return;
      e.preventDefault();
      // The selected clip must not go with its note.
      e.stopPropagation();
      if (e.repeat) return;
      if (remove) cmdDeleteNote(ref);
      else edit(e.currentTarget);
    },
    onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.focus({ preventScroll: true });
      setMenu({
        x: e.clientX,
        y: e.clientY,
        items: [
          { label: t("notes.edit"), shortcut: "Enter", action: () => edit(el) },
          "separator",
          { label: t(ref.owner === "media" ? "notes.deleteFromFile" : "notes.delete"), shortcut: "Del", action: () => cmdDeleteNote(ref) },
        ],
      });
    },
  });
  return { on, menu: menu && createPortal(<ContextMenu menu={menu} onClose={close} />, document.body) };
}
