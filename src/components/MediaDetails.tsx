import { useTranslation } from "react-i18next";
import { addNote, newNote } from "../model/notes";
import { timecode } from "edit-shared/model/time";
import type { MediaItem } from "edit-shared/model/project";
import { useEditor } from "../store/editor";
import { CommitInput, LabelSwatches, NoteRow } from "./ClipEditor";
import { Icon } from "edit-shared/Icon";

/**
 * Description, tags, colour and notes of a media file. Notes are placed at the
 * source player's position and show up on every clip that uses that moment.
 */
export function MediaDetails({ media, player }: { media: MediaItem; player: React.RefObject<HTMLMediaElement | null> }) {
  const { t } = useTranslation();
  const fps = useEditor((s) => s.project.settings.fps);
  const patch = (fn: (m: MediaItem) => void) =>
    useEditor.getState().patchProject((p) => {
      const m = p.media.find((x) => x.id === media.id);
      if (m) fn(m);
    });
  const notes = media.notes ?? [];
  const seek = (t: number) => {
    if (player.current) player.current.currentTime = t;
  };

  return (
    <div className="media-details">
      <label className="field">
        <span>{t("media.description")}</span>
        <CommitInput value={media.description ?? ""} multiline placeholder={t("media.descriptionPlaceholder")} onCommit={(v) => patch((m) => void (m.description = v.trim() || undefined))} />
      </label>
      <label className="field">
        <span>{t("media.tags")}</span>
        <CommitInput
          value={(media.tags ?? []).join(", ")}
          placeholder={t("media.tagsPlaceholder")}
          onCommit={(v) =>
            patch((m) => {
              const tags = v.split(",").map((x) => x.trim()).filter(Boolean);
              m.tags = tags.length ? [...new Set(tags)] : undefined;
            })
          }
        />
      </label>
      <div className="field">
        <span>{t("notes.color")}</span>
        <LabelSwatches value={media.color} onChange={(c) => patch((m) => void (m.color = c))} />
      </div>

      {media.kind !== "image" && (
        <div className="media-notes">
          <div className="section-head">
            <h3>{t("media.fileNotes")}</h3>
            <button
              className="btn small"
              onClick={() => {
                const at = player.current?.currentTime ?? 0;
                useEditor.getState().edit((p) => void addNote(p, "media", media.id, newNote(Math.round(at * fps) / fps, t("notes.newNote"))));
              }}
            >
              <Icon name="plus" size={12} /> {t("media.addNoteHere")}
            </button>
          </div>
          <p className="field-hint">{t("media.fileNotesHint")}</p>
          {notes.map((n) => (
            <div key={n.id} className="media-note">
              <button className="note-time-btn" onClick={() => seek(n.t)} title={t("notes.jump")}>
                {timecode(n.t, fps)}
              </button>
              <NoteRow note={n} refTo={{ owner: "media", ownerId: media.id, noteId: n.id }} time={null} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
