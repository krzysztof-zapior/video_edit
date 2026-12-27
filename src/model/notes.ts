// Notes on clips, on media files and on the timeline, plus clip duplication.
import { uid } from "edit-shared/id";
import { expandLinked, findClip, findMedia, findTrack, pasteClips } from "edit-shared/model/ops";
import { clipEnd } from "edit-shared/model/time";
import type { Clip, LabelColor, MediaItem, Note, Project, Track } from "edit-shared/model/project";

export type NoteOwner = "clip" | "media" | "timeline";

/** Identifies a note wherever it is stored. */
export interface NoteRef {
  owner: NoteOwner;
  /** Clip or media id; empty for timeline markers. */
  ownerId: string;
  noteId: string;
}

export function newNote(t: number, title: string, color: LabelColor = "yellow", duration = 0): Note {
  return { id: uid(), t, duration: Math.max(0, duration), title, text: "", color };
}

/** A note as it appears on a clip: timeline position of its start and visible length. */
export interface PlacedNote {
  note: Note;
  ref: NoteRef;
  /** Timeline time of the note's start (may lie before the clip if it began earlier). */
  time: number;
  /** Timeline seconds from the clip start to the note (for drawing). */
  offset: number;
}

/** Clip notes and notes of its media file that fall within the clip's source range. */
export function notesOnClip(p: Project, clip: Clip): PlacedNote[] {
  const out: PlacedNote[] = [];
  const add = (n: Note, ref: NoteRef) => {
    // A note is shown if any part of it overlaps the used part of the source.
    const end = n.t + n.duration;
    if (end < clip.in - 1e-6 || n.t > clip.out + 1e-6) return;
    out.push({ note: n, ref, time: clip.start + (n.t - clip.in), offset: n.t - clip.in });
  };
  for (const n of clip.notes ?? []) add(n, { owner: "clip", ownerId: clip.id, noteId: n.id });
  const media = findMedia(p, clip.mediaId);
  for (const n of media?.notes ?? []) add(n, { owner: "media", ownerId: media!.id, noteId: n.id });
  return out.sort((a, b) => a.time - b.time);
}

export interface NoteEntry {
  key: string;
  ref: NoteRef;
  note: Note;
  /** Timeline time, or null for a media note not used on the timeline. */
  time: number | null;
  clip?: Clip;
  media?: MediaItem;
  track?: Track;
}

/** Every note in the project, for the Notes panel: markers, clip notes and media notes. */
export function allNotes(p: Project): NoteEntry[] {
  const entries: NoteEntry[] = [];
  for (const n of p.markers ?? []) {
    entries.push({ key: `t:${n.id}`, ref: { owner: "timeline", ownerId: "", noteId: n.id }, note: n, time: n.t });
  }
  const shownMediaNotes = new Set<string>();
  for (const clip of p.clips) {
    const track = findTrack(p, clip.trackId);
    const media = findMedia(p, clip.mediaId);
    for (const placed of notesOnClip(p, clip)) {
      if (placed.ref.owner === "media") shownMediaNotes.add(placed.note.id);
      entries.push({ key: `${clip.id}:${placed.note.id}`, ref: placed.ref, note: placed.note, time: placed.time, clip, media, track });
    }
  }
  for (const media of p.media) {
    for (const n of media.notes ?? []) {
      if (shownMediaNotes.has(n.id)) continue;
      entries.push({ key: `m:${n.id}`, ref: { owner: "media", ownerId: media.id, noteId: n.id }, note: n, time: null, media });
    }
  }
  return entries.sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l");

/** Case- and accent-insensitive search over notes and the names they belong to. */
export function searchNotes(entries: NoteEntry[], query: string): NoteEntry[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  return entries.filter((e) => {
    const hay = normalize(
      [e.note.title, e.note.text, e.clip?.name, e.media?.name, e.media?.description, ...(e.media?.tags ?? [])].join(" "),
    );
    return words.every((w) => hay.includes(w));
  });
}

/** Media pool search: name, description, tags and notes. */
export function mediaMatches(m: MediaItem, query: string): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = normalize([m.name, m.description, ...(m.tags ?? []), ...(m.notes ?? []).flatMap((n) => [n.title, n.text])].join(" "));
  return words.every((w) => hay.includes(w));
}

/** The array a note lives in, safe to change in a draft (what undo snapshots share is copied first). */
function noteList(p: Project, ref: NoteRef): Note[] | undefined {
  if (ref.owner === "timeline") {
    p.markers = [...(p.markers ?? [])];
    return p.markers;
  }
  if (ref.owner === "clip") {
    const c = findClip(p, ref.ownerId);
    return c ? (c.notes ??= []) : undefined;
  }
  const m = findMedia(p, ref.ownerId);
  if (!m) return undefined;
  const notes = [...(m.notes ?? [])];
  p.media = p.media.map((x) => (x === m ? { ...m, notes } : x));
  return notes;
}

export function findNote(p: Project, ref: NoteRef): Note | undefined {
  const list =
    ref.owner === "timeline"
      ? p.markers
      : ref.owner === "clip"
        ? findClip(p, ref.ownerId)?.notes
        : findMedia(p, ref.ownerId)?.notes;
  return list?.find((n) => n.id === ref.noteId);
}

export function addNote(p: Project, owner: NoteOwner, ownerId: string, note: Note): NoteRef | null {
  const list = noteList(p, { owner, ownerId, noteId: note.id });
  if (!list) return null;
  list.push(note);
  list.sort((a, b) => a.t - b.t);
  return { owner, ownerId, noteId: note.id };
}

export function updateNote(p: Project, ref: NoteRef, patch: Partial<Omit<Note, "id">>) {
  const list = noteList(p, ref);
  const i = list?.findIndex((n) => n.id === ref.noteId) ?? -1;
  if (!list || i < 0) return;
  list[i] = { ...list[i], ...patch };
  if (patch.t !== undefined) list.sort((a, b) => a.t - b.t);
}

export function deleteNote(p: Project, ref: NoteRef) {
  const list = noteList(p, ref);
  const i = list?.findIndex((n) => n.id === ref.noteId) ?? -1;
  if (list && i >= 0) list.splice(i, 1);
}

/**
 * Note for time `t` on `clip`: source-anchored, and spanning the in/out marks when
 * they lie inside the clip.
 */
export function noteForClipAt(p: Project, clip: Clip, t: number, title: string): Note {
  const inside = (x?: number) => x !== undefined && x >= clip.start - 1e-6 && x <= clipEnd(clip) + 1e-6;
  if (inside(p.markIn) && inside(p.markOut) && p.markOut! > p.markIn!) {
    return newNote(clip.in + (p.markIn! - clip.start), title, "yellow", p.markOut! - p.markIn!);
  }
  return newNote(clip.in + (t - clip.start), title);
}

/**
 * Copies the selection (with linked partners) right after its own end, keeping
 * tracks and spacing. Returns the new clip ids.
 */
export function duplicateClips(p: Project, ids: Iterable<string>): string[] {
  const all = expandLinked(p, ids);
  const clips = p.clips.filter((c) => all.has(c.id));
  if (!clips.length) return [];
  const end = Math.max(...clips.map(clipEnd));
  const start = Math.min(...clips.map((c) => c.start));
  return pasteClips(p, structuredClone(clips), start + (end - start));
}
