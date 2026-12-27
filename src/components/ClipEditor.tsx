import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cmdDeleteNote, cmdSetClipColor } from "../lib/commands";
import { addNote, findNote, noteForClipAt, notesOnClip, updateNote, type NoteRef } from "../model/notes";
import { findClip, findMedia } from "edit-shared/model/ops";
import { clipEnd, timecode } from "edit-shared/model/time";
import { LABEL_COLORS, type LabelColor, type Note } from "edit-shared/model/project";
import { useEditor } from "../store/editor";
import { Icon } from "edit-shared/Icon";

/** Colour picker for labels: "none" plus the label palette. */
export function LabelSwatches({ value, onChange, allowNone = true }: { value?: LabelColor; onChange: (c: LabelColor | undefined) => void; allowNone?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="swatches" role="radiogroup" aria-label={t("notes.color")}>
      {allowNone && (
        <button className={`swatch none ${!value ? "active" : ""}`} onClick={() => onChange(undefined)} title={t("notes.noColor")} aria-checked={!value} role="radio" />
      )}
      {LABEL_COLORS.map((c) => (
        <button key={c} className={`swatch label-${c} ${value === c ? "active" : ""}`} onClick={() => onChange(c)} title={t(`colors.${c}`)} aria-checked={value === c} role="radio" />
      ))}
    </div>
  );
}

/** Text field that commits on blur or Enter, so typing makes one undo step. */
export function CommitInput({ value, onCommit, multiline, autoFocus, placeholder }: { value: string; onCommit: (v: string) => void; multiline?: boolean; autoFocus?: boolean; placeholder?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => text !== value && onCommit(text);
  const props = {
    value: text,
    placeholder,
    autoFocus,
    spellCheck: false,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(e.target.value),
    onBlur: commit,
    onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => autoFocus && e.target.select(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && (!multiline || e.ctrlKey)) (e.target as HTMLElement).blur();
      if (e.key === "Escape") {
        setText(value);
        (e.target as HTMLElement).blur();
      }
    },
  };
  return multiline ? <textarea rows={2} {...props} /> : <input {...props} />;
}

export function NoteRow({ note, refTo, time, autoFocus, fromFile }: { note: Note; refTo: NoteRef; time: number | null; autoFocus?: boolean; fromFile?: boolean }) {
  const { t } = useTranslation();
  const fps = useEditor((s) => s.project.settings.fps);
  const update = (patch: Partial<Note>) => useEditor.getState().edit((p) => updateNote(p, refTo, patch));
  return (
    <div className={`note-row label-border-${note.color}`}>
      <div className="note-row-head">
        <button
          className={`note-dot label-${note.color}`}
          title={t("notes.color")}
          onClick={() => update({ color: LABEL_COLORS[(LABEL_COLORS.indexOf(note.color) + 1) % LABEL_COLORS.length] })}
        />
        <CommitInput value={note.title} onCommit={(title) => update({ title })} autoFocus={autoFocus} placeholder={t("notes.titlePlaceholder")} />
        <button
          className="icon-btn small"
          title={t("notes.jump")}
          disabled={time === null}
          onClick={() => time !== null && useEditor.getState().setPlayhead(time)}
        >
          <Icon name="stepFwd" size={12} />
        </button>
        <button className="icon-btn small" title={t("notes.delete")} onClick={() => cmdDeleteNote(refTo)}>
          <Icon name="trash" size={12} />
        </button>
      </div>
      <CommitInput value={note.text} onCommit={(text) => update({ text })} multiline placeholder={t("notes.textPlaceholder")} />
      <div className="note-row-meta">
        {time !== null && <span>{timecode(time, fps)}</span>}
        <label>
          {t("notes.span")}
          <input
            type="number"
            min={0}
            step={0.5}
            value={Math.round(note.duration * 100) / 100}
            onChange={(e) => update({ duration: Math.max(0, Number(e.target.value)) })}
          />
          s
        </label>
        {fromFile && <span className="note-owner">{t("notes.onFile")}</span>}
      </div>
    </div>
  );
}

/** Popover for a clip's name, colour and notes, or for a single timeline marker. */
export function ClipEditor() {
  const { t } = useTranslation();
  const editor = useEditor((s) => s.clipEditor);
  const close = useEditor((s) => s.setClipEditor);
  const project = useEditor((s) => s.project);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!editor || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.min(editor.x, window.innerWidth - r.width - 8)),
      top: Math.max(8, Math.min(editor.y, window.innerHeight - r.height - 8)),
    });
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    // Blurring first commits a field being typed in before the popover unmounts.
    const shut = () => {
      (document.activeElement as HTMLElement | null)?.blur();
      close(null);
    };
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) shut();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && shut();
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [editor, close]);

  if (!editor) return null;
  const clip = editor.clipId ? findClip(project, editor.clipId) : undefined;

  // Timeline marker on its own.
  if (!editor.clipId && editor.noteId) {
    const refTo: NoteRef = { owner: "timeline", ownerId: "", noteId: editor.noteId };
    const note = findNote(project, refTo);
    if (!note) return null;
    return (
      <div className="clip-editor" ref={ref} style={pos} role="dialog" aria-label={t("notes.marker")}>
        <div className="clip-editor-head">
          <h3>{t("notes.marker")}</h3>
          <button className="icon-btn small" onClick={() => close(null)} aria-label={t("common.close")}>
            <Icon name="close" size={12} />
          </button>
        </div>
        <NoteRow note={note} refTo={refTo} time={note.t} autoFocus />
      </div>
    );
  }
  if (!clip) return null;
  const media = findMedia(project, clip.mediaId);
  const notes = notesOnClip(project, clip);
  const playhead = useEditor.getState().playhead;
  const inside = playhead >= clip.start && playhead < clipEnd(clip);

  return (
    <div className="clip-editor" ref={ref} style={pos} role="dialog" aria-label={t("notes.clip")}>
      <div className="clip-editor-head">
        <h3>{t("notes.clip")}</h3>
        <button className="icon-btn small" onClick={() => close(null)} aria-label={t("common.close")}>
          <Icon name="close" size={12} />
        </button>
      </div>
      <label className="field">
        <span>{t("notes.clipName")}</span>
        <CommitInput
          value={clip.name}
          autoFocus={!editor.noteId}
          onCommit={(name) => useEditor.getState().edit((p) => void (findClip(p, clip.id)!.name = name.trim() || media?.name || clip.name))}
        />
      </label>
      {media && media.name !== clip.name && <p className="field-hint">{t("notes.file", { name: media.name })}</p>}
      <div className="field">
        <span>{t("notes.color")}</span>
        <LabelSwatches value={clip.color} onChange={(c) => cmdSetClipColor([clip.id], c)} />
      </div>

      <div className="clip-editor-notes">
        <div className="section-head">
          <h3>{t("notes.title")}</h3>
          <button
            className="btn small"
            onClick={() => {
              const note = noteForClipAt(project, clip, inside ? playhead : clip.start, t("notes.newNote"));
              useEditor.getState().edit((p) => void addNote(p, "clip", clip.id, note));
              useEditor.getState().setClipEditor({ ...editor, noteId: note.id });
            }}
          >
            <Icon name="plus" size={12} /> {t("notes.add")}
          </button>
        </div>
        {notes.length === 0 && <p className="field-hint">{t("notes.empty")}</p>}
        {notes.map((n) => (
          <NoteRow key={n.ref.noteId} note={n.note} refTo={n.ref} time={n.time} autoFocus={n.ref.noteId === editor.noteId} fromFile={n.ref.owner === "media"} />
        ))}
      </div>
    </div>
  );
}
