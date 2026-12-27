// User-level commands shared by menus, toolbar buttons and keyboard shortcuts.
import { ask, message, open, save } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import i18n from "../i18n";
import { player } from "../engine/player";
import { renderStill } from "../engine/still";
import { MEDIA_EXTENSIONS, importFiles, revalidateMedia, whenSettled } from "../media/importer";
import { textSize } from "edit-shared/engine/text";
import {
  addTrack,
  closeGap,
  compatibleTrack,
  defaultClipLength,
  deleteClips,
  expandLinked,
  findClip,
  findMedia,
  findTrack,
  markedRange,
  insertMedia,
  removeTrack,
  replaceClipMedia,
  type PlaceMode,
  moveClips,
  newProject,
  pasteClips,
  projectDuration,
  setLinked,
  settleClips,
  splitClips,
  tracksOf,
  type ClipPlacement,
} from "edit-shared/model/ops";
import { clipEnd, frameRound, isGenerated, timecode, toSource } from "edit-shared/model/time";
import { insertTitle, DEFAULT_TITLE_DURATION, type TitleTemplate } from "../model/titles";
import { insertFreeze } from "edit-shared/model/retime";
import { cutSpans } from "../model/silence";
import { DEFAULT_SHAPE_DURATION, insertArea, insertLine, insertShape, insertSketch, type ShapePreset, type SketchDraft } from "../model/shapes";
import { DEFAULT_TRANSITION, nearestCut, setTransition } from "edit-shared/model/transitions";
import { addNote, deleteNote, duplicateClips, findNote, newNote, noteForClipAt, type NoteRef } from "../model/notes";
import type { Clip, EffectKind, LabelColor, Project, TransitionKind } from "edit-shared/model/project";
import { addEffect } from "edit-shared/model/effects";
import { parseProject, PROJECT_EXT, ProjectFileError, serializeProject } from "../model/projectFile";
import { parseVpj, planFromVpj } from "../import/videopad";
import { folderContents, folderOrTop, removeFolder } from "../model/folders";
import { useEditor, type SketchTool } from "../store/editor";
import { clearAutosave } from "./autosave";
import { backend, basename, dirname, joinPath } from "./backend";
import { addRecent, removeRecent } from "./recent";

const st = () => useEditor.getState();

async function confirmDiscard(): Promise<boolean> {
  if (!st().dirty) return true;
  return ask(i18n.t("dialog.discardChanges"), { title: "VideoEdit", kind: "warning" });
}

export async function cmdNewProject() {
  if (!(await confirmDiscard())) return;
  player.pause();
  st().loadProject(newProject(i18n.t("project.untitled")), null);
  void clearAutosave();
}

export async function cmdOpenProject() {
  if (!(await confirmDiscard())) return;
  const path = await open({
    filters: [
      { name: i18n.t("project.openFilter"), extensions: [PROJECT_EXT, "vpj"] },
      { name: "VideoEdit", extensions: [PROJECT_EXT] },
      { name: "VideoPad", extensions: ["vpj"] },
    ],
  });
  if (typeof path !== "string") return;
  await openAnyProject(path);
}

/** Opens a .vproj or a VideoPad project; says so when it cannot be read. */
async function openAnyProject(path: string) {
  try {
    if (/\.vpj$/i.test(path)) {
      const r = await importVideoPadFile(path);
      const lines = [i18n.t("vpj.summary", { clips: r.clips, files: r.files })];
      if (r.missing.length) lines.push(i18n.t("vpj.missing", { n: r.missing.length }) + "\n" + r.missing.join("\n"));
      for (const w of r.warnings) lines.push("• " + w);
      lines.push(i18n.t("vpj.saveHint"));
      await message(lines.join("\n\n"), { title: i18n.t("vpj.title"), kind: r.missing.length ? "warning" : "info" });
    } else {
      // Two windows saving the same file would overwrite each other's work.
      const elsewhere = await backend.openElsewhere(path).catch(() => false);
      if (elsewhere && !(await ask(i18n.t("dialog.openElsewhere", { name: basename(path) }), { title: "VideoEdit", kind: "warning" }))) return;
      await openProjectFile(path);
    }
  } catch (e) {
    st().toast("error", e instanceof ProjectFileError ? i18n.t("error.notAProject") : String(e));
  }
}

/** The file name without the project extension: what a project saved there is called. */
const projectStem = (path: string) => basename(path).replace(new RegExp(`\\.${PROJECT_EXT}$`, "i"), "");

/** Whether a project still has the name a new one gets (in any language). */
const isUntitled = (name: string) => ["Untitled Project", i18n.t("project.untitled", { lng: "en" }), i18n.t("project.untitled", { lng: "pl" })].includes(name.trim()) || !name.trim();

/** Loads a .vproj file into the editor (no dialogs); media is re-checked in the background. */
export async function openProjectFile(path: string): Promise<Project> {
  const parsed = parseProject(await backend.readText(path));
  // Saved before it was named: it goes by its file name.
  if (isUntitled(parsed.name)) parsed.name = projectStem(path);
  player.pause();
  st().loadProject(parsed, path);
  void clearAutosave();
  parsed.media.forEach((m) => void revalidateMedia(m));
  addRecent(path, parsed.name);
  return parsed;
}

/** Opens a project from the recent list (asking about unsaved changes first). */
export async function cmdOpenRecent(path: string) {
  if (!(await confirmDiscard())) return;
  if (!(await backend.fileExists(path))) {
    st().toast("error", i18n.t("recent.gone", { path }));
    removeRecent(path);
    return;
  }
  await openAnyProject(path);
}

/** Opens the project the program was started with, if any. */
export async function openStartupFile() {
  const path = await backend.startupFile().catch(() => null);
  if (path && (await confirmDiscard())) await openAnyProject(path);
}

/** Writes the current project to `path` and marks it saved. */
export async function saveProjectFile(path: string) {
  await backend.writeText(path, serializeProject(st().project));
  st().markSaved(path);
  void clearAutosave();
  // An imported VideoPad project joins the list here, once it exists in our format.
  addRecent(path, st().project.name);
}

export async function cmdSaveProject(saveAs = false): Promise<boolean> {
  let path = st().projectPath;
  if (!path || saveAs) {
    const chosen = await save({
      defaultPath: `${st().project.name}.${PROJECT_EXT}`,
      filters: [{ name: "VideoEdit Project", extensions: [PROJECT_EXT] }],
    });
    if (!chosen) return false;
    path = chosen;
    // The name typed in the dialog becomes the project's name (title bar, export, recent list).
    st().patchProject((p) => void (p.name = projectStem(chosen)));
  }
  try {
    await saveProjectFile(path);
    st().toast("success", i18n.t("toast.saved"));
    return true;
  } catch (e) {
    st().toast("error", String(e));
    return false;
  }
}

export async function cmdImportMedia() {
  const picked = await open({
    multiple: true,
    filters: [{ name: i18n.t("media.filesFilter"), extensions: MEDIA_EXTENSIONS }],
  });
  if (!picked) return;
  const ids = await importFiles(Array.isArray(picked) ? picked : [picked]);
  revealMedia(ids[0]);
}

/** Explicit edits (F9 insert, F10 overwrite); without one, drops follow the "Rozsuwaj" switch. */
export type EditMode = "overwrite" | "insert";

const placeMode = (mode?: EditMode): PlaceMode => mode ?? (st().ripple ? "push" : "overwrite");

/** Drag ids for library items that are not media files. */
export const TITLE_PREFIX = "title:";
export const SHAPE_PREFIX = "shape:";
export const TRANSITION_PREFIX = "transition:";
export const EFFECT_PREFIX = "effect:";

/** The clip on a video track at a time (what an effect dropped there lands on). */
export function clipAt(p: Project, trackId: string, time: number): Clip | undefined {
  return p.clips.find((c) => c.trackId === trackId && c.start <= time + 1e-6 && clipEnd(c) > time + 1e-6);
}

/** Adds an effect to the selected video clips at the playhead (or to the topmost clip there). */
export function cmdAddEffect(kind: EffectKind) {
  const { project: p, playhead, selection } = st();
  const video = (c: Clip) => findTrack(p, c.trackId)?.kind === "video";
  let ids = selection.filter((id) => {
    const c = findClip(p, id);
    return c && video(c);
  });
  if (!ids.length) {
    const top = [...tracksOf(p, "video")].reverse().map((tr) => clipAt(p, tr.id, playhead)).find((c) => c && !c.disabled);
    if (top) ids = [top.id];
  }
  if (!ids.length) {
    st().toast("error", i18n.t("effects.noClip"));
    return;
  }
  st().edit((d) => {
    for (const id of ids) {
      const c = findClip(d, id)!;
      addEffect(d, id, kind, Math.min(Math.max(playhead, c.start), clipEnd(c)));
    }
  });
  st().setSelection(ids);
}

/**
 * Drops a pool item onto a track at a time: media, a title template or a transition
 * (applied to the nearest cut). Returns false when the track does not accept it.
 */
export function placeMedia(mediaId: string, trackId: string, time: number, mode?: EditMode): boolean {
  if (mediaId.startsWith(TITLE_PREFIX)) {
    let id: string | null = null;
    st().edit((d) => {
      id = insertTitle(d, mediaId.slice(TITLE_PREFIX.length) as TitleTemplate, trackId, frameRound(time, d.settings.fps), placeMode(mode));
    });
    if (id) st().setSelection([id]);
    return !!id;
  }
  if (mediaId.startsWith(SHAPE_PREFIX)) {
    const name = mediaId.slice(SHAPE_PREFIX.length) as ShapePreset;
    let id: string | null = null;
    st().edit((d) => {
      id = insertShape(d, name, i18n.t(`shapes.preset.${name}`), trackId, frameRound(time, d.settings.fps), placeMode(mode));
    });
    if (id) st().setSelection([id]);
    return !!id;
  }
  if (mediaId.startsWith(EFFECT_PREFIX)) {
    const target = clipAt(st().project, trackId, time);
    if (!target || findTrack(st().project, trackId)?.kind !== "video") return false;
    const kind = mediaId.slice(EFFECT_PREFIX.length) as EffectKind;
    st().edit((d) => void addEffect(d, target.id, kind, time));
    st().setSelection([target.id]);
    return true;
  }
  if (mediaId.startsWith(TRANSITION_PREFIX)) {
    const cut = nearestCut(st().project, time, Math.max(1, 20 / st().zoom), trackId);
    if (!cut) return false;
    const kind = mediaId.slice(TRANSITION_PREFIX.length) as TransitionKind;
    st().edit((d) => setTransition(d, cut.clip.id, { kind, duration: cut.clip.transitionOut?.duration ?? DEFAULT_TRANSITION.duration }));
    st().setSelection([cut.clip.id]);
    return true;
  }
  const p = st().project;
  const media = findMedia(p, mediaId);
  if (!media || media.status === "importing" || media.status === "error") return false;
  if (!compatibleTrack(p, media, trackId)) return false;
  let ids: string[] = [];
  st().edit((d) => {
    const at = frameRound(time, d.settings.fps);
    ids = insertMedia(d, media, trackId, at, placeMode(mode));
  });
  st().setSelection(ids);
  return ids.length > 0;
}

/** F9 / F10: edits the selected pool media in at the playhead on the first free compatible track. */
export function cmdEditAtPlayhead(mode: EditMode) {
  const { project: p, selectedMediaId } = st();
  const media = selectedMediaId ? findMedia(p, selectedMediaId) : undefined;
  if (!media) {
    st().toast("info", i18n.t("timeline.selectMediaFirst"));
    return;
  }
  const track = tracksOf(p, media.kind === "audio" ? "audio" : "video").find((t) => !t.locked);
  if (track) placeMedia(media.id, track.id, st().playhead, mode);
}

/** The pool media selected for an edit at the playhead, or a hint when there is none. */
function selectedPoolMedia() {
  const { project: p, selectedMediaId } = st();
  const media = selectedMediaId ? findMedia(p, selectedMediaId) : undefined;
  if (!media || media.status === "importing" || media.status === "error") {
    st().toast("info", i18n.t("timeline.selectMediaFirst"));
    return undefined;
  }
  return media;
}

/**
 * F11 Replace: the clip under the playhead (the selected one, else on the active track,
 * else the topmost) takes the selected pool media, keeping its place, length and look.
 */
export function cmdReplaceAtPlayhead() {
  const media = selectedPoolMedia();
  if (!media) return;
  const { project: p, playhead, selection, activeTrackId } = st();
  const kind = media.kind === "audio" ? "audio" : "video";
  const under = p.clips
    .filter((c) => !isGenerated(c) && findTrack(p, c.trackId)?.kind === kind && !findTrack(p, c.trackId)?.locked && c.start <= playhead + 1e-6 && clipEnd(c) > playhead)
    .sort((a, b) => tracksOf(p, kind).findIndex((t) => t.id === b.trackId) - tracksOf(p, kind).findIndex((t) => t.id === a.trackId));
  const target = under.find((c) => selection.includes(c.id)) ?? under.find((c) => c.trackId === activeTrackId) ?? under[0];
  if (!target) {
    st().toast("info", i18n.t("timeline.nothingToReplace"));
    return;
  }
  st().edit((d) => replaceClipMedia(d, target.id, media));
  st().setSelection([target.id]);
}

/** Deletes a track, asking first when clips are on it (they go with it; Ctrl+Z brings both back). */
export async function cmdRemoveTrack(trackId: string) {
  const p = st().project;
  const track = findTrack(p, trackId);
  if (!track) return;
  const n = p.clips.filter((c) => c.trackId === trackId).length;
  if (n > 0) {
    const ok = await ask(i18n.t("timeline.removeTrackConfirm", { name: track.name, count: n }), { title: "VideoEdit", kind: "warning" });
    if (!ok) return;
  }
  st().edit((d) => removeTrack(d, trackId));
}

/** F12 Place on top: on the first free track above whatever is under the playhead (made if needed). */
export function cmdPlaceOnTop() {
  const media = selectedPoolMedia();
  if (!media) return;
  let ids: string[] = [];
  st().edit((d) => {
    const at = frameRound(st().playhead, d.settings.fps);
    const end = at + defaultClipLength(media);
    const free = (kind: "video" | "audio") => {
      const lanes = tracksOf(d, kind);
      const busy = lanes.map((t) => d.clips.some((c) => c.trackId === t.id && c.start < end - 1e-6 && clipEnd(c) > at + 1e-6));
      let i = busy.lastIndexOf(true) + 1;
      while (i < lanes.length && lanes[i].locked) i++;
      return i < lanes.length ? lanes[i] : addTrack(d, kind);
    };
    const track = free(media.kind === "audio" ? "audio" : "video");
    const audio = media.kind === "video" && media.hasAudio ? free("audio") : undefined;
    ids = insertMedia(d, media, track.id, at, "overwrite", audio?.id);
  });
  st().setSelection(ids);
}

/** Shift+F12 Append: the selected pool media after the last clip on its first track. */
export function cmdAppendSelected() {
  const media = selectedPoolMedia();
  if (media) cmdAppendToTimeline(media.id);
}

/** Appends media after the last clip on its first compatible track. */
export function cmdAppendToTimeline(mediaId: string) {
  const p = st().project;
  const media = findMedia(p, mediaId);
  if (!media) return;
  const track = tracksOf(p, media.kind === "audio" ? "audio" : "video").find((t) => !t.locked);
  if (!track) return;
  const end = p.clips.filter((c) => c.trackId === track.id).reduce((e, c) => Math.max(e, clipEnd(c)), 0);
  placeMedia(mediaId, track.id, end);
}

export function cmdSplitAtPlayhead() {
  const { playhead, selection } = st();
  const t = frameRound(playhead, st().project.settings.fps);
  st().edit((d) => {
    splitClips(d, t, selection.length ? expandLinked(d, selection) : undefined);
  });
}

/** The video clip a picture command at the playhead acts on: the selected one there, else the topmost. */
function videoClipAtPlayhead(): Clip | null {
  const { project: p, playhead, selection } = st();
  const t = frameRound(playhead, p.settings.fps);
  const here = p.clips.filter((c) => {
    const m = findMedia(p, c.mediaId);
    return m?.kind === "video" && findTrack(p, c.trackId)?.kind === "video" && !c.disabled && c.start <= t + 1e-6 && clipEnd(c) > t + 1e-6;
  });
  const video = tracksOf(p, "video");
  return here.find((c) => selection.includes(c.id)) ?? here.sort((a, b) => video.findIndex((x) => x.id === b.trackId) - video.findIndex((x) => x.id === a.trackId))[0] ?? null;
}

/** Freeze frame (Shift+R): the frame at the playhead held for 2 s, the rest of the clip moving later. */
export function cmdFreezeFrame() {
  player.pause();
  const clip = videoClipAtPlayhead();
  if (!clip) {
    st().toast("error", i18n.t("retime.noClip"));
    return;
  }
  const t = frameRound(st().playhead, st().project.settings.fps);
  let id: string | null = null;
  st().edit((d) => void (id = insertFreeze(d, clip.id, t)));
  if (id) st().setSelection([id]);
}

/**
 * Plays a clip backwards: its stretch of footage (picture and linked sound) is rendered
 * reversed into the cache and the clip, with its linked partners, switched to that copy.
 */
export async function cmdReverseClip(clipId: string) {
  player.pause();
  const p = st().project;
  const clip = findClip(p, clipId);
  const media = clip && findMedia(p, clip.mediaId);
  if (!clip || !media || media.kind === "image" || isGenerated(clip) || clip.hold !== undefined) {
    st().toast("error", i18n.t("retime.cantReverse"));
    return;
  }
  const s0 = toSource(clip, clip.in);
  const s1 = Math.min(media.duration, toSource(clip, clip.out));
  st().toast("info", i18n.t("retime.reversing"));
  try {
    const path = await backend.reverseMedia(media.path, s0, s1 - s0, media.fps || p.settings.fps, media.kind === "video", media.hasAudio);
    const [id] = await importFiles([path]);
    const reversed = id ? await whenSettled(id) : undefined;
    if (!reversed || reversed.status !== "ready") throw new Error(reversed?.error ?? "import failed");
    st().edit((d) => {
      const m = d.media.find((x) => x.id === reversed.id);
      if (m) m.name = i18n.t("retime.reversedName", { name: media.name });
      for (const cid of expandLinked(d, [clipId])) {
        const c = d.clips.find((x) => x.id === cid);
        if (!c || c.mediaId !== media.id) continue;
        // Same length on the timeline; keyframes and notes keep their place in the clip.
        const shift = c.in;
        c.mediaId = reversed.id;
        c.in = 0;
        c.out -= shift;
        for (const kfs of Object.values(c.keyframes ?? {})) for (const kf of kfs) kf.t -= shift;
        delete c.notes;
        if (!c.name.endsWith(" ⏪")) c.name += " ⏪";
      }
    });
    st().toast("success", i18n.t("retime.reversed"));
  } catch (e) {
    st().toast("error", i18n.t("retime.reverseFailed", { error: String(e) }));
  }
}

export function cmdDeleteSelection(ripple: boolean) {
  const { selection, project: p } = st();
  // Nothing selected but a range marked: the range goes, on every unlocked track.
  // A missing In counts from the start and a missing Out to the end, as the ruler shows it.
  if (!selection.length && markedRange(p)) return cmdDeleteRange(ripple);
  if (!selection.length) return;
  st().edit((d) => deleteClips(d, new Set(selection), ripple));
  st().setSelection([]);
}

/**
 * Deletes the In–Out range on all unlocked tracks: clips are cut at both marks (linked pairs
 * stay linked). `ripple` closes the gap, so everything after it moves back.
 */
export function cmdDeleteRange(ripple: boolean) {
  const range = markedRange(st().project);
  if (!range || range.to - range.from < 1e-6) return;
  const { from: markIn, to: markOut } = range;
  st().edit((d) => {
    cutSpans(d, [{ from: markIn, to: markOut }], new Set(d.tracks.map((t) => t.id)), true, ripple);
  });
  setMarks((p) => {
    p.markIn = undefined;
    p.markOut = undefined;
  });
  st().setSelection([]);
  player.pause();
  st().setPlayhead(markIn);
  const secs = (markOut - markIn).toFixed(2).replace(".", i18n.language === "pl" ? "," : ".");
  st().toast("success", i18n.t(ripple ? "timeline.rangeCut" : "timeline.rangeLifted", { secs }));
}

/**
 * Y: selects everything from the playhead on, on all unlocked tracks (Shift+Y: everything
 * before it) – then one drag moves it all.
 */
export function cmdSelectFrom(dir: 1 | -1) {
  const { project: p, playhead } = st();
  const ids = p.clips
    .filter((c) => !findTrack(p, c.trackId)?.locked && (dir > 0 ? clipEnd(c) > playhead + 1e-6 : c.start < playhead - 1e-6))
    .map((c) => c.id);
  st().setSelection([...expandLinked(p, ids)]);
}

export function cmdSelectAll() {
  st().setSelection(st().project.clips.map((c) => c.id));
}

/** Takes files out of the library (never off the disk); asks first when clips on the timeline go with them. */
export async function cmdRemoveMedia(mediaIds: string[]) {
  const p = st().project;
  const ids = new Set(mediaIds);
  const items = p.media.filter((m) => ids.has(m.id));
  if (!items.length) return;
  const name = items.length === 1 ? items[0].name : i18n.t("media.files", { n: items.length });
  const count = p.clips.filter((c) => ids.has(c.mediaId)).length;
  if (count > 0) {
    const ok = await ask(i18n.t(items.length === 1 ? "media.inUseConfirm" : "media.inUseConfirmMany", { name, count }), { title: "VideoEdit", kind: "warning" });
    if (!ok) return;
  }
  st().removeMedia(ids);
  st().toast("success", i18n.t("media.removed", { name }));
}

/** Deletes a library folder. An empty one goes at once; otherwise asks whether what is in it goes too. */
export async function cmdRemoveFolder(id: string) {
  const p = st().project;
  const folder = p.folders?.find((f) => f.id === id);
  if (!folder) return;
  const inside = folderContents(p, id);
  const subfolders = inside.folders.length - 1;
  if (subfolders || inside.media.length) {
    const media = new Set(inside.media);
    const clips = p.clips.filter((c) => media.has(c.mediaId)).length;
    const text = [i18n.t("folders.removeAsk", { name: folder.name, files: inside.media.length, folders: subfolders })];
    if (clips) text.push(i18n.t("folders.removeClips", { count: clips }));
    text.push(i18n.t("folders.removeDisk"));
    // The destructive choice needs its own button: anything but the two answers changes nothing.
    const buttons = { yes: i18n.t("folders.removeAll"), no: i18n.t("folders.removeOnly"), cancel: i18n.t("folders.removeCancel") };
    const answer = await message(text.join("\n\n"), { title: "VideoEdit", kind: "warning", buttons });
    if (answer === buttons.yes) {
      const gone = new Set(inside.folders);
      st().removeMedia(media);
      st().patchProject((d) => void (d.folders = d.folders?.filter((f) => !gone.has(f.id))));
      return;
    }
    if (answer !== buttons.no) return;
  }
  st().patchProject((d) => removeFolder(d, id));
}

/** Opens the library folder an imported file is in, when it is not the open one (it was in the library already). */
export function revealMedia(id: string | undefined) {
  const { project: p, folderId } = st();
  const m = p.media.find((x) => x.id === id);
  if (!m) return;
  const folder = folderOrTop(p, m.folderId);
  if (folder !== folderOrTop(p, folderId)) st().openFolder(folder);
}

/** Takes every file no clip uses out of the library, after asking. */
export async function cmdRemoveUnusedMedia() {
  const p = st().project;
  const used = new Set(p.clips.map((c) => c.mediaId));
  const ids = new Set(p.media.filter((m) => !used.has(m.id)).map((m) => m.id));
  if (!ids.size) return;
  const ok = await ask(i18n.t("media.removeUnusedConfirm", { count: ids.size }), { title: "VideoEdit", kind: "warning" });
  if (ok) st().removeMedia(ids);
}

// ---------- clipboard ----------

let clipboard: Clip[] = [];

export function cmdCopy() {
  const { project: p, selection } = st();
  const ids = expandLinked(p, selection);
  clipboard = structuredClone(p.clips.filter((c) => ids.has(c.id)));
  return clipboard.length > 0;
}

export function cmdCut() {
  if (cmdCopy()) cmdDeleteSelection(false);
}

/** Pastes at `at` (default: playhead) on the clips' original tracks. */
export function cmdPaste(at?: number) {
  if (!clipboard.length) return;
  const time = frameRound(at ?? st().playhead, st().project.settings.fps);
  let ids: string[] = [];
  st().edit((d) => {
    ids = pasteClips(d, clipboard, time, st().ripple);
  });
  st().setSelection(ids);
}

export const hasClipboard = () => clipboard.length > 0;

/**
 * Video track for something pasted from the system clipboard at `t`..`end`: the
 * active (last clicked) track when it is an unlocked video track, otherwise the
 * lowest free video track above V1, or a new one.
 */
function pasteTrack(d: Project, t: number, end: number) {
  const active = findTrack(d, st().activeTrackId ?? "");
  if (active && active.kind === "video" && !active.locked) return active;
  const free = tracksOf(d, "video")
    .slice(1)
    .find((tr) => !tr.locked && !d.clips.some((c) => c.trackId === tr.id && c.start < end && clipEnd(c) > t));
  return free ?? addTrack(d, "video");
}

const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/bmp": "bmp" };

/**
 * Ctrl+V with an image in the system clipboard: saves it (in a "pasted" folder
 * next to the project, or the app's own one for an unsaved project), imports it
 * and puts it at the playhead on the active track.
 */
export async function cmdPasteImage(image: Blob) {
  const t = frameRound(st().playhead, st().project.settings.fps);
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const name = `paste-${stamp}-${Math.random().toString(36).slice(2, 6)}.${IMAGE_TYPES[image.type] ?? "png"}`;
  const projectPath = st().projectPath;
  try {
    const path = await backend.savePastedImage(new Uint8Array(await image.arrayBuffer()), name, projectPath ? joinPath(dirname(projectPath), "pasted") : undefined);
    const [id] = await importFiles([path]);
    const media = id ? await whenSettled(id) : undefined;
    if (!media || media.status === "error") throw new Error(i18n.t("paste.imageFailed"));
    let ids: string[] = [];
    st().edit((d) => {
      ids = insertMedia(d, media, pasteTrack(d, t, t + defaultClipLength(media)).id, t, placeMode());
    });
    st().setSelection(ids);
  } catch (e) {
    st().toast("error", e instanceof Error ? e.message : String(e));
  }
}

/** Ctrl+V with text in the system clipboard: a simple title at the playhead on the active track. */
export function cmdPasteText(text: string) {
  const t = frameRound(st().playhead, st().project.settings.fps);
  const { width, height } = st().project.settings;
  const content = text.replace(/\r\n?/g, "\n").trim().slice(0, 1000);
  if (!content) return;
  let id: string | null = null;
  st().edit((d) => {
    id = insertTitle(d, "title", pasteTrack(d, t, t + DEFAULT_TITLE_DURATION).id, t, placeMode());
    const clip = id ? findClip(d, id) : undefined;
    if (!clip?.text) return;
    clip.text.content = content;
    // Wrapped in a box 90 % of the frame wide (adjustable in the inspector).
    clip.text.wrap = Math.round(width * 0.9);
    clip.name = content.split("\n")[0].slice(0, 60);
    // Shrink long text until it fits 80 % of the frame height (wrapping changes as it shrinks).
    for (let i = 0; i < 8; i++) {
      const box = textSize(clip.text);
      const k = Math.min((width * 0.95) / box.width, (height * 0.8) / box.height);
      if (k >= 1 || clip.text.size <= 8) break;
      clip.text.size = Math.max(8, Math.floor(clip.text.size * Math.max(0.5, k)));
    }
  });
  if (id) st().setSelection([id]);
}

// ---------- clip operations ----------

/** Moves the selection by whole frames (, and . keys). */
export function cmdNudge(frames: number) {
  const { project: p, selection } = st();
  if (!selection.length) return;
  const ids = expandLinked(p, selection);
  const originals = new Map<string, ClipPlacement>();
  for (const c of p.clips) {
    if (ids.has(c.id) && !findTrack(p, c.trackId)?.locked) originals.set(c.id, { start: c.start, trackId: c.trackId });
  }
  if (!originals.size) return;
  st().edit((d) => {
    moveClips(d, originals, frames / d.settings.fps, 0, "video");
    settleClips(d, new Set(originals.keys()));
  });
}

export function cmdToggleDisabled() {
  const { project: p, selection } = st();
  if (!selection.length) return;
  const ids = expandLinked(p, selection);
  const disable = p.clips.some((c) => ids.has(c.id) && !c.disabled);
  st().edit((d) => {
    for (const c of d.clips) if (ids.has(c.id)) c.disabled = disable || undefined;
  });
}

/** Links the selection into one group, or unlinks it when it is already linked. */
export function cmdToggleLink() {
  const { project: p, selection } = st();
  const ids = new Set(selection);
  const clips = p.clips.filter((c) => ids.has(c.id));
  if (!clips.length) return;
  const allLinked = clips.every((c) => c.linkId && c.linkId === clips[0].linkId) && clips.length > 1;
  const unlink = allLinked || (clips.length === 1 && !!clips[0].linkId);
  st().edit((d) => setLinked(d, unlink ? expandLinked(d, ids) : ids, !unlink));
}

export function cmdCloseGap(trackId: string, time: number) {
  st().edit((d) => void closeGap(d, trackId, time));
}

// ---------- in / out marks ----------

const setMarks = (fn: (p: Project) => void) => st().patchProject(fn);

// Marking In or Out deselects clips: Delete then cuts the marked range, not a clip
// that happened to be selected (e.g. by clicking it to move the playhead).
export function cmdMarkIn() {
  const t = frameRound(st().playhead, st().project.settings.fps);
  st().setSelection([]);
  setMarks((p) => {
    p.markIn = t;
    if (p.markOut !== undefined && p.markOut <= t) p.markOut = undefined;
  });
}

export function cmdMarkOut() {
  const t = frameRound(st().playhead, st().project.settings.fps);
  st().setSelection([]);
  setMarks((p) => {
    p.markOut = t;
    if (p.markIn !== undefined && p.markIn >= t) p.markIn = undefined;
  });
}

export function cmdClearMarks(which: "in" | "out" | "both") {
  setMarks((p) => {
    if (which !== "out") p.markIn = undefined;
    if (which !== "in") p.markOut = undefined;
  });
}

/** X: marks the span of the clip under the playhead (selected clip preferred). */
export function cmdMarkClip() {
  const { project: p, playhead, selection } = st();
  const under = (c: Clip) => c.start <= playhead + 1e-9 && clipEnd(c) > playhead;
  const selected = selection.map((id) => findClip(p, id)).filter((c): c is Clip => !!c && under(c));
  const clip =
    selected[0] ??
    tracksOf(p, "video")
      .reverse()
      .concat(tracksOf(p, "audio"))
      .map((t) => p.clips.find((c) => c.trackId === t.id && !c.disabled && under(c)))
      .find(Boolean);
  if (!clip) return;
  setMarks((d) => {
    d.markIn = clip.start;
    d.markOut = clipEnd(clip);
  });
}

export function cmdGoToMark(which: "in" | "out") {
  const p = st().project;
  const t = which === "in" ? p.markIn : p.markOut;
  if (t === undefined) return;
  player.pause();
  st().setPlayhead(Math.min(t, projectDuration(p)));
}

// ---------- titles and transitions ----------

/** Adds a title at the playhead on the lowest video track that is free there (a new one if needed). */
/** Double-click in the library: a shape at the playhead on the first free track above V1. */
export function cmdAddShape(name: ShapePreset) {
  const t = frameRound(st().playhead, st().project.settings.fps);
  let id: string | null = null;
  st().edit((d) => {
    const end = t + DEFAULT_SHAPE_DURATION;
    const free = tracksOf(d, "video")
      .slice(1)
      .find((tr) => !tr.locked && !d.clips.some((c) => c.trackId === tr.id && c.start < end && clipEnd(c) > t));
    const track = free ?? addTrack(d, "video");
    id = insertShape(d, name, i18n.t(`shapes.preset.${name}`), track.id, t);
  });
  if (id) st().setSelection([id]);
}

/** Saves the frame at the playhead as a PNG or JPEG (full size, as rendered; the output framing when the viewer shows it). */
export async function cmdSaveStill() {
  player.pause();
  const s = st();
  const t = s.playhead;
  const fps = s.project.settings.fps;
  const name = `${s.project.name} ${timecode(t, fps).replace(/:/g, "-")}.png`;
  const path = await save({
    defaultPath: name,
    filters: [
      { name: "PNG", extensions: ["png"] },
      { name: "JPEG", extensions: ["jpg", "jpeg"] },
    ],
  });
  if (!path) return;
  try {
    const jpeg = /.jpe?g$/i.test(path);
    const format = s.viewOutput && s.outputFormat ? s.outputFormat : undefined;
    const bytes = await renderStill(st().project, t, jpeg ? "image/jpeg" : "image/png", format);
    const out = await backend.savePastedImage(bytes, basename(path), dirname(path));
    st().toast("success", i18n.t("still.saved", { path: out }));
  } catch (e) {
    st().toast("error", i18n.t("still.failed", { error: String(e) }));
  }
}

/**
 * Full-screen viewer on or off (P; Esc leaves): the picture alone on the whole screen.
 * The docked viewer takes the app window full screen; an undocked
 * one fills its own window.
 */
export async function cmdToggleCinema(on = !st().cinema) {
  if (on === st().cinema) return;
  st().setSketching(false);
  st().setCinema(on);
  if (!st().viewerPopout) {
    try {
      await getCurrentWindow().setFullscreen(on);
    } catch {
      // The picture still fills the window.
    }
  }
  if (on) st().toast("info", i18n.t("viewer.cinemaHint"));
}

/** Starts drawing a closed area over the viewer (playback stops). */
export function cmdStartArea(open = false) {
  player.pause();
  st().setSketching(false);
  st().setDrawingArea(true, open);
}

/** Puts a drawn closed area on the first free video track above V1 (or a new one) at the playhead. */
export function cmdAddArea(points: [number, number][], smooth: boolean, open = false) {
  const t = frameRound(st().playhead, st().project.settings.fps);
  let id: string | null = null;
  st().edit((d) => {
    const end = t + DEFAULT_SHAPE_DURATION;
    const free = tracksOf(d, "video")
      .slice(1)
      .find((tr) => !tr.locked && !d.clips.some((c) => c.trackId === tr.id && c.start < end && clipEnd(c) > t));
    const track = free ?? addTrack(d, "video");
    id = insertArea(d, points, smooth, i18n.t(open ? "polyline.name" : "shapes.preset.area"), track.id, t, open);
  });
  if (id) st().setSelection([id]);
}

/** Starts drawing a line or an arrow from point to point over the viewer (playback stops). */
export function cmdStartLine(kind: "line" | "arrow") {
  player.pause();
  st().setSketching(false);
  st().setDrawingLine(kind);
}

/** Puts a line drawn from `a` to `b` on the first free video track above V1 (or a new one) at the playhead. */
export function cmdAddLine(kind: "line" | "arrow", a: [number, number], b: [number, number]) {
  const t = frameRound(st().playhead, st().project.settings.fps);
  let id: string | null = null;
  st().edit((d) => {
    const end = t + DEFAULT_SHAPE_DURATION;
    const free = tracksOf(d, "video")
      .slice(1)
      .find((tr) => !tr.locked && !d.clips.some((c) => c.trackId === tr.id && c.start < end && clipEnd(c) > t));
    const track = free ?? addTrack(d, "video");
    id = insertLine(d, kind, a, b, i18n.t(`shapes.kind.${kind}`), track.id, t);
  });
  if (id) st().setSelection([id]);
}

/** Starts drawing freehand over the viewer (playback stops: you draw on the frame you see). */
export function cmdStartSketch(tool?: SketchTool) {
  player.pause();
  st().setDrawingArea(false);
  st().setDrawingLine(null);
  st().setSketching(true, tool);
}

/** Puts a finished drawing on the first free video track above V1 (or a new one) at the playhead. */
export function cmdAddSketch(draft: SketchDraft) {
  const t = frameRound(st().playhead, st().project.settings.fps);
  let id: string | null = null;
  st().edit((d) => {
    // Long enough for the drawing to draw itself and stay a moment.
    const end = t + Math.max(DEFAULT_SHAPE_DURATION, draft.focus ? 0 : (draft.strokes.at(-1)?.at(-2) ?? 0) + 2);
    const free = tracksOf(d, "video")
      .slice(1)
      .find((tr) => !tr.locked && !d.clips.some((c) => c.trackId === tr.id && c.start < end && clipEnd(c) > t));
    const track = free ?? addTrack(d, "video");
    id = insertSketch(d, draft, i18n.t(draft.focus ? "shapes.kind.focus" : "shapes.kind.sketch"), track.id, t);
  });
  if (id) st().setSelection([id]);
}

export function cmdAddTitle(name: TitleTemplate) {
  const t = frameRound(st().playhead, st().project.settings.fps);
  let id: string | null = null;
  st().edit((d) => {
    const end = t + DEFAULT_TITLE_DURATION;
    const free = tracksOf(d, "video")
      .slice(1)
      .find((tr) => !tr.locked && !d.clips.some((c) => c.trackId === tr.id && c.start < end && clipEnd(c) > t));
    const track = free ?? addTrack(d, "video");
    id = insertTitle(d, name, track.id, t);
  });
  if (id) st().setSelection([id]);
}

/**
 * Ctrl+T: adds a transition at the cut nearest the playhead (within 2 s),
 * preferring tracks of the selected clips. Linked audio gets a crossfade.
 */
export function cmdAddTransition(kind: TransitionKind = DEFAULT_TRANSITION.kind) {
  const { project: p, playhead, selection } = st();
  const tracks = new Set(selection.map((id) => findClip(p, id)?.trackId).filter(Boolean));
  const candidates = tracks.size
    ? [...tracks].map((tr) => nearestCut(p, playhead, 2, tr!)).filter((c): c is NonNullable<typeof c> => !!c)
    : [nearestCut(p, playhead, 2)].filter((c): c is NonNullable<typeof c> => !!c);
  if (!candidates.length) {
    st().toast("info", i18n.t("timeline.noCutNear"));
    return;
  }
  st().edit((d) => {
    for (const c of candidates) setTransition(d, c.clip.id, { kind, duration: c.clip.transitionOut?.duration ?? DEFAULT_TRANSITION.duration });
  });
  st().setSelection(candidates.map((c) => c.clip.id));
}

export function cmdRemoveTransition(clipId: string) {
  st().edit((d) => setTransition(d, clipId, null));
}

// ---------- notes, labels, duplicate ----------

/** Deletes a note wherever it lives; Ctrl+Z brings it back. */
export function cmdDeleteNote(ref: NoteRef) {
  if (!findNote(st().project, ref)) return;
  st().edit((p) => deleteNote(p, ref));
  // The popover of a timeline marker shows nothing else: left open, it would go on taking the keys.
  if (st().clipEditor?.noteId === ref.noteId && !st().clipEditor?.clipId) st().setClipEditor(null);
}

/** Opens the name/colour/notes popover next to a clip on the timeline. */
export function cmdOpenClipEditor(clipId: string, noteId?: string) {
  const el = document.querySelector<HTMLElement>(`[data-clip-id="${clipId}"]`);
  const r = el?.getBoundingClientRect();
  st().setClipEditor({ clipId, noteId, x: r ? r.left : window.innerWidth / 3, y: r ? r.bottom + 6 : window.innerHeight / 3 });
}

/**
 * M: adds a note at the playhead to the selected clip under it (or the topmost clip
 * under it); with no clip there, adds a timeline marker. Opens it for typing.
 */
export function cmdAddNote() {
  const { project: p, playhead, selection } = st();
  const under = (c: Clip) => c.start <= playhead + 1e-6 && clipEnd(c) > playhead - 1e-6;
  const selected = selection.map((id) => findClip(p, id)).filter((c): c is Clip => !!c && under(c));
  const clip =
    selected.find((c) => findTrack(p, c.trackId)?.kind === "audio") ??
    selected[0] ??
    tracksOf(p, "video")
      .reverse()
      .concat(tracksOf(p, "audio"))
      .map((t) => p.clips.find((c) => c.trackId === t.id && under(c)))
      .find(Boolean);
  const title = i18n.t("notes.newNote");
  if (clip) {
    const note = noteForClipAt(p, clip, playhead, title);
    st().edit((d) => void addNote(d, "clip", clip.id, note));
    st().setSelection([clip.id]);
    st().setNotesVisible(true);
    requestAnimationFrame(() => cmdOpenClipEditor(clip.id, note.id));
  } else {
    const note = newNote(frameRound(playhead, p.settings.fps), i18n.t("notes.newMarker"), "blue");
    st().edit((d) => void addNote(d, "timeline", "", note));
    st().setClipEditor({ clipId: "", noteId: note.id, x: window.innerWidth / 2 - 160, y: 160 });
  }
}

export function cmdDuplicate() {
  const { selection } = st();
  if (!selection.length) return;
  let ids: string[] = [];
  st().edit((d) => {
    ids = duplicateClips(d, selection);
  });
  st().setSelection(ids);
}

/**
 * Look transition: splits the clip (and linked audio) at `t` and dissolves the
 * picture across the cut, so the right part can get another look. Audio gets no
 * crossfade: blending identical sound would bump the level in the middle.
 * Returns the id of the new right-hand clip.
 */
export function cmdLookTransition(clipId: string, t: number): string | null {
  const clip = findClip(st().project, clipId);
  if (!clip || t <= clip.start + 0.05 || t >= clipEnd(clip) - 0.05) {
    st().toast("info", i18n.t("color.lookTransitionInside"));
    return null;
  }
  let rightId: string | null = null;
  st().edit((d) => {
    const at = frameRound(t, d.settings.fps);
    const created = splitClips(d, at, expandLinked(d, [clipId]));
    const right = created.map((id) => findClip(d, id)).find((c) => c?.trackId === clip.trackId);
    const left = findClip(d, clipId);
    if (!right || !left) return;
    left.transitionOut = { kind: "dissolve", duration: 1 };
    rightId = right.id;
  });
  if (rightId) st().setSelection([rightId]);
  return rightId;
}

/** Target peak for normalising, dBFS. */
const NORMALIZE_PEAK = -1;

/**
 * Sets the gain of the selected audio clips so each clip's loudest moment peaks
 * at -1 dBFS (measured with FFmpeg over the part of the file the clip uses).
 */
export async function cmdNormalize(ids: string[]) {
  const p = st().project;
  const targets = expandLinked(p, ids);
  const clips = p.clips.filter((c) => targets.has(c.id) && findTrack(p, c.trackId)?.kind === "audio" && findMedia(p, c.mediaId)?.hasAudio);
  if (!clips.length) {
    st().toast("info", i18n.t("audio.normalizeNone"));
    return;
  }
  const gains = new Map<string, number>();
  for (const c of clips) {
    const media = findMedia(p, c.mediaId)!;
    try {
      const peak = await backend.audioPeak(media.path, c.in, c.out - c.in);
      if (Number.isFinite(peak) && peak > -90) gains.set(c.id, Math.pow(10, (NORMALIZE_PEAK - peak) / 20));
    } catch (e) {
      st().toast("error", `${c.name}: ${e}`);
    }
  }
  if (!gains.size) return;
  st().edit((d) => {
    for (const c of d.clips) {
      const g = gains.get(c.id);
      if (g === undefined) continue;
      // Animated volume keeps its shape, scaled so the static level becomes the new gain.
      const kfs = c.keyframes?.volume;
      if (kfs?.length) {
        const ratio = g / (c.volume || 1);
        for (const k of kfs) k.v *= ratio;
      }
      c.volume = g;
    }
  });
  st().toast("success", i18n.t("audio.normalized", { n: gains.size }));
}

export function cmdSetClipColor(ids: Iterable<string>, color: LabelColor | undefined) {
  const set = new Set(ids);
  st().edit((d) => {
    for (const c of d.clips) if (set.has(c.id)) c.color = color;
  });
}

// ---------- VideoPad import ----------

/** Resolves with the id of the media item for `path` once the importer has added it. */
function mediaIdFor(path: string): Promise<string> {
  const find = () => st().project.media.find((m) => m.path.toLowerCase() === path.toLowerCase())?.id;
  return new Promise((resolve) => {
    const now = find();
    if (now) return resolve(now);
    const unsub = useEditor.subscribe(() => {
      const id = find();
      if (id) {
        unsub();
        resolve(id);
      }
    });
  });
}

export interface VideoPadImportResult {
  clips: number;
  files: number;
  missing: string[];
  warnings: string[];
}

/**
 * Opens a VideoPad project as a new, unsaved VideoEdit project: same output size,
 * tracks, clip placement, captions, transitions, fades and volumes. Media keeps
 * importing (thumbnails, optimized copies) in the background.
 */
export async function importVideoPadFile(path: string): Promise<VideoPadImportResult> {
  const vpj = parseVpj(await backend.readText(path));
  let plan = planFromVpj(vpj);
  player.pause();
  const name = basename(path).replace(/\.vpj$/i, "");
  st().loadProject({ ...newProject(name), settings: { ...plan.settings }, tracks: plan.tracks, clips: [] }, null);
  void clearAutosave();

  const files = [...plan.files.values()];
  const missing: string[] = [];
  for (const f of files) if (!(await backend.fileExists(f.path))) missing.push(f.path);
  // Missing files still get a (offline) media item so their clips keep their place.
  void importFiles(files.map((f) => f.path));
  const ids = new Map<string, string>();
  for (const [key, f] of plan.files) ids.set(key, await mediaIdFor(f.path));

  if (plan.sizeFromMedia) {
    // Output size followed the footage in VideoPad: use the video most clips come from.
    const uses = new Map<string, number>();
    for (const c of plan.clips) if (c.mediaId) uses.set(c.mediaId, (uses.get(c.mediaId) ?? 0) + 1);
    const videos = [...uses]
      .map(([key, n]) => ({ n, media: findMedia(st().project, ids.get(key) ?? "") }))
      .filter((v) => v.media?.kind === "video" && v.media.width > 0)
      .sort((a, b) => b.n - a.n);
    const m = videos[0]?.media;
    if (m) {
      // The frame rate follows the footage too, unless VideoPad was set to change it.
      const fps = vpj.output.EditOutput_ChangeFramerate === "1" ? plan.settings.fps : Math.round((m.fps || plan.settings.fps) * 1000) / 1000;
      plan = planFromVpj(vpj, { width: m.width, height: m.height, fps });
      st().patchProject((p) => {
        p.settings = { ...p.settings, ...plan.settings };
        // The new plan has its own track ids.
        p.tracks = plan.tracks;
      });
    }
  }

  st().patchProject((p) => {
    p.clips = plan.clips.map((c) => (isGenerated(c) ? c : { ...c, mediaId: ids.get(c.mediaId) ?? c.mediaId }));
  });
  st().setSelection([]);
  st().setPlayhead(0);
  window.dispatchEvent(new Event("videoedit:fit-timeline"));
  return { clips: plan.clips.length, files: files.length, missing, warnings: plan.warnings };
}
