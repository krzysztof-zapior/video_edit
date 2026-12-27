import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { cmdAddNote, cmdOpenClipEditor } from "../lib/commands";
import { useNoteActions } from "./useNoteActions";
import { allNotes, searchNotes, type NoteEntry } from "../model/notes";
import { timecode } from "edit-shared/model/time";
import { useEditor } from "../store/editor";
import { Icon } from "edit-shared/Icon";

/** Jumps to a note: playhead, selection and timeline scroll. */
function reveal(e: NoteEntry) {
  const st = useEditor.getState();
  if (e.time === null) {
    // Only in the raw file: show it on the Media page where its notes are edited.
    if (e.media) st.selectMedia(e.media.id);
    st.setPage("media");
    return;
  }
  st.setPlayhead(e.time);
  if (e.clip) st.setSelection([e.clip.id]);
  window.dispatchEvent(new CustomEvent("videoedit:reveal-time", { detail: e.time }));
}

function edit(e: NoteEntry, el: HTMLElement) {
  const r = el.getBoundingClientRect();
  if (e.ref.owner === "timeline") useEditor.getState().setClipEditor({ clipId: "", noteId: e.note.id, x: r.right + 8, y: r.top });
  else if (e.clip) cmdOpenClipEditor(e.clip.id, e.note.id);
  else reveal(e);
}

/** Every note in the project with search; click to jump there, double-click to edit. */
export function NotesPanel() {
  const { t } = useTranslation();
  const project = useEditor((s) => s.project);
  const fps = project.settings.fps;
  const [query, setQuery] = useState("");
  const actions = useNoteActions();
  const entries = useMemo(() => searchNotes(allNotes(project), query), [project, query]);

  return (
    <>
      <div className="search">
        <Icon name="search" size={14} />
        <input placeholder={t("notes.search")} value={query} onChange={(e) => setQuery(e.target.value)} spellCheck={false} />
      </div>
      <div className="notes-list">
        {entries.length === 0 && (
          <div className="notes-empty">
            <p>{query ? t("notes.noMatches") : t("notes.none")}</p>
            {!query && (
              <button className="btn small" onClick={cmdAddNote}>
                <Icon name="plus" size={12} /> {t("notes.addAtPlayhead")}
              </button>
            )}
          </div>
        )}
        {entries.map((e) => (
          <button
            key={e.key}
            className={`note-entry label-border-${e.note.color}`}
            {...actions.on(e.ref, (el) => edit(e, el))}
            onClick={() => reveal(e)}
            onDoubleClick={(ev) => edit(e, ev.currentTarget)}
            title={t("notes.entryHint")}
          >
            <div className="note-entry-head">
              <span className={`note-dot label-${e.note.color}`} />
              <strong>{e.note.title || "—"}</strong>
              <span className="note-time">{e.time !== null ? timecode(e.time, fps) : t("notes.inFileOnly")}</span>
            </div>
            {e.note.text && <p className="note-entry-text">{e.note.text}</p>}
            <div className="note-entry-meta">
              {e.ref.owner === "timeline" ? (
                <span>{t("notes.onTimeline")}</span>
              ) : (
                <>
                  {e.track && <span className="note-track">{e.track.name}</span>}
                  <span>{e.clip?.name ?? e.media?.name}</span>
                  {e.ref.owner === "media" && <span className="note-owner">{t("notes.onFile")}</span>}
                </>
              )}
            </div>
          </button>
        ))}
      </div>
      {actions.menu}
    </>
  );
}
