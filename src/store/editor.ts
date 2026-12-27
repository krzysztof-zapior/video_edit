import { create } from "zustand";
import { uid } from "edit-shared/id";
import { newProject } from "edit-shared/model/ops";
import { pruneTransitions } from "edit-shared/model/transitions";
import type { OutputFormat } from "edit-shared/engine/compositor";
import type { Clip, MediaItem, Note, Project, SketchBrush, Track } from "edit-shared/model/project";

export type Page = "media" | "edit" | "color" | "audio" | "deliver";
export type Tool = "select" | "trim" | "blade";

/** Undo history covers the timeline and all notes; the media pool is otherwise not part of it. */
interface Snapshot {
  tracks: Track[];
  clips: Clip[];
  markers?: Note[];
  /** Notes in the raw files, by media id. */
  fileNotes: Map<string, Note[] | undefined>;
}

/** What the drawing bar draws with: a brush, or a focus window (everything outside it is blurred). */
export type SketchTool = SketchBrush | "focus";

export interface Toast {
  id: string;
  kind: "info" | "success" | "error";
  text: string;
}

export interface MediaDrag {
  mediaId: string;
  x: number;
  y: number;
  /** Ctrl held: insert (ripple) instead of overwrite. */
  insert: boolean;
}

interface EditorState {
  project: Project;
  projectPath: string | null;
  dirty: boolean;
  past: Snapshot[];
  future: Snapshot[];
  gestureBase: Snapshot | null;

  page: Page;
  tool: Tool;
  snapping: boolean;
  /** "Rozsuwaj": placed and moved clips push others aside instead of overwriting them. */
  ripple: boolean;
  selection: string[];
  selectedMediaId: string | null;
  /** All files selected in the library (Ctrl / Shift+click); `selectedMediaId` is the one clicked last. */
  mediaSelection: string[];
  /** Library folder that is open; null = the top level. */
  folderId: string | null;
  /** Track last clicked on the timeline: where Ctrl+V puts pasted images and text. */
  activeTrackId: string | null;
  playhead: number;
  playing: boolean;
  /** Current shuttle speed (negative = reverse); 1 when not playing. */
  playRate: number;
  /** Time of the last successful autosave. */
  lastAutosave: number | null;
  /** Timeline zoom, pixels per second. */
  zoom: number;
  mediaDrag: MediaDrag | null;
  settingsOpen: boolean;
  toasts: Toast[];
  /** Size and framing chosen on the Deliver page. */
  outputFormat: OutputFormat | null;
  /** Edit viewer shows the output framing instead of the whole timeline frame. */
  viewOutput: boolean;
  /** The viewer is undocked into a window of its own. */
  viewerPopout: boolean;
  /** Freehand drawing over the viewer is in progress. */
  sketching: boolean;
  /** Drawing tool to start with; null = the one used last. */
  sketchTool: SketchTool | null;
  /** Clips the "Remove silence" dialog is open for. */
  silenceFor: string[] | null;
  /** Full-screen viewer: the picture alone. */
  cinema: boolean;
  /** A closed area is being drawn over the viewer. */
  drawingArea: boolean;
  /** The area being drawn stays open: a polyline. */
  drawingOpen: boolean;
  /** A line or an arrow is being drawn from point to point over the viewer. */
  drawingLine: "line" | "arrow" | null;
  /** Notes above clips: shown permanently, or while Alt is held. */
  notesVisible: boolean;
  notesPeek: boolean;
  /** Clip whose name/colour/notes popover is open, optionally focusing one note. */
  clipEditor: { clipId: string; noteId?: string; x: number; y: number } | null;
  /** Media item under the pointer in the pool (Space previews it). */
  hoverMediaId: string | null;
  /** Media item being auditioned from the pool. */
  previewMediaId: string | null;
  /** Open help topic id, or null when help is closed. */
  help: string | null;

  /** Applies an undoable change. */
  edit: (fn: (p: Project) => void) => void;
  /** Starts a drag-style change; intermediate edits are collapsed into one undo step. */
  beginGesture: () => void;
  editTransient: (fn: (p: Project) => void) => void;
  endGesture: () => void;
  undo: () => void;
  redo: () => void;

  /** Non-undoable project changes (media pool, settings, name). */
  patchProject: (fn: (p: Project) => void) => void;
  addMedia: (m: MediaItem) => void;
  /** Takes files out of the library, along with their clips on the timeline (undo brings back both). */
  removeMedia: (ids: Set<string>) => void;
  updateMedia: (id: string, patch: Partial<MediaItem>) => void;

  loadProject: (p: Project, path: string | null) => void;
  markSaved: (path: string) => void;

  setPage: (p: Page) => void;
  setTool: (t: Tool) => void;
  setSnapping: (on: boolean) => void;
  setRipple: (on: boolean) => void;
  setSelection: (ids: string[]) => void;
  selectMedia: (id: string | null) => void;
  setMediaSelection: (ids: string[], last: string | null) => void;
  openFolder: (id: string | null) => void;
  setActiveTrack: (id: string | null) => void;
  setPlayhead: (t: number) => void;
  setPlaying: (on: boolean, rate?: number) => void;
  setLastAutosave: (t: number | null) => void;
  setZoom: (z: number) => void;
  setMediaDrag: (d: MediaDrag | null) => void;
  setSettingsOpen: (on: boolean) => void;
  setOutputFormat: (f: OutputFormat | null) => void;
  setViewOutput: (on: boolean) => void;
  setViewerPopout: (on: boolean) => void;
  setSketching: (on: boolean, tool?: SketchTool) => void;
  setSilenceFor: (ids: string[] | null) => void;
  setCinema: (on: boolean) => void;
  setDrawingArea: (on: boolean, open?: boolean) => void;
  setDrawingLine: (kind: "line" | "arrow" | null) => void;
  setNotesVisible: (on: boolean) => void;
  setNotesPeek: (on: boolean) => void;
  setClipEditor: (e: EditorState["clipEditor"]) => void;
  setHoverMediaId: (id: string | null) => void;
  setPreviewMediaId: (id: string | null) => void;
  setHelp: (topic: string | null) => void;
  toast: (kind: Toast["kind"], text: string) => void;
  dismissToast: (id: string) => void;
}

const HISTORY_LIMIT = 200;

/** "Rozsuwaj" is on unless it was switched off. */
function readRipple(): boolean {
  try {
    return localStorage.getItem("videoedit.ripple") !== "0";
  } catch {
    return true;
  }
}

/** Output framing remembered from the last Deliver session. */
function savedOutputFormat(): OutputFormat | null {
  try {
    const s = JSON.parse(localStorage.getItem("videoedit.deliver") ?? "null");
    if (!s?.width || !s?.height) return null;
    return { width: s.width, height: s.height, reframe: s.reframe ?? "blur", offset: s.offset ?? 0 };
  } catch {
    return null;
  }
}
export const MIN_ZOOM = 2;
/** At 30 frames a second a frame is then 88 px wide: room for a label on each. */
export const MAX_ZOOM = 2640;

const snapshot = (p: Project): Snapshot => ({ tracks: p.tracks, clips: p.clips, markers: p.markers, fileNotes: new Map(p.media.map((m) => [m.id, m.notes])) });
const sameSnapshot = (a: Snapshot, b: Snapshot) =>
  a.tracks === b.tracks && a.clips === b.clips && a.markers === b.markers && [...b.fileNotes].every(([id, notes]) => !a.fileNotes.has(id) || a.fileNotes.get(id) === notes);

/** The project as it was in a snapshot. Files imported since then stay as they are. */
function restored(p: Project, s: Snapshot): Project {
  const next = withClipMedia({ ...p, tracks: s.tracks, clips: s.clips, markers: s.markers });
  const changed = (m: MediaItem) => s.fileNotes.has(m.id) && s.fileNotes.get(m.id) !== m.notes;
  return next.media.some(changed) ? { ...next, media: next.media.map((m) => (changed(m) ? { ...m, notes: s.fileNotes.get(m.id) } : m)) } : next;
}

/** Copies only the parts edits touch; media is shared by reference. */
function draft(p: Project): Project {
  return { ...p, settings: { ...p.settings }, tracks: structuredClone(p.tracks), clips: structuredClone(p.clips) };
}

/** Keeps array identity when nothing changed, so no-op edits do not create undo steps. */
function commitDraft(prev: Project, next: Project): Project {
  const tracksSame = JSON.stringify(prev.tracks) === JSON.stringify(next.tracks);
  const clipsSame = JSON.stringify(prev.clips) === JSON.stringify(next.clips);
  return { ...next, tracks: tracksSame ? prev.tracks : next.tracks, clips: clipsSame ? prev.clips : next.clips };
}

function pruneSelection(selection: string[], p: Project) {
  const ids = new Set(p.clips.map((c) => c.id));
  return selection.filter((id) => ids.has(id));
}

/**
 * Media taken out of the library, kept for undo: history does not hold the library, so a
 * step back can bring back clips whose file has been removed in the meantime.
 */
const removedMedia = new Map<string, MediaItem>();
function withClipMedia(p: Project): Project {
  const have = new Set(p.media.map((m) => m.id));
  const missing = [...new Set(p.clips.map((c) => c.mediaId))].flatMap((id) => (have.has(id) ? [] : (removedMedia.get(id) ?? [])));
  return missing.length ? { ...p, media: [...p.media, ...missing] } : p;
}

export const useEditor = create<EditorState>()((set, get) => ({
  project: newProject(),
  projectPath: null,
  dirty: false,
  past: [],
  future: [],
  gestureBase: null,

  page: "edit",
  tool: "select",
  snapping: true,
  ripple: readRipple(),
  selection: [],
  selectedMediaId: null,
  mediaSelection: [],
  folderId: null,
  activeTrackId: null,
  playhead: 0,
  playing: false,
  playRate: 1,
  lastAutosave: null,
  zoom: 60,
  mediaDrag: null,
  settingsOpen: false,
  toasts: [],
  outputFormat: savedOutputFormat(),
  viewOutput: false,
  viewerPopout: false,
  sketching: false,
  sketchTool: null,
  silenceFor: null,
  cinema: false,
  drawingArea: false,
  drawingOpen: false,
  drawingLine: null,
  notesVisible: true,
  notesPeek: false,
  clipEditor: null,
  hoverMediaId: null,
  previewMediaId: null,
  help: null,

  edit: (fn) => {
    const { project, past } = get();
    const next = draft(project);
    fn(next);
    next.clips = pruneTransitions(next);
    const committed = commitDraft(project, next);
    if (sameSnapshot(snapshot(project), snapshot(committed))) return;
    set({
      project: committed,
      past: [...past, snapshot(project)].slice(-HISTORY_LIMIT),
      future: [],
      dirty: true,
      selection: pruneSelection(get().selection, committed),
    });
  },

  beginGesture: () => set({ gestureBase: snapshot(get().project) }),

  editTransient: (fn) => {
    const { project } = get();
    const next = draft(project);
    fn(next);
    set({ project: commitDraft(project, next) });
  },

  endGesture: () => {
    const { gestureBase, past } = get();
    if (!gestureBase) return;
    // Transitions whose cut the gesture pulled apart are dropped now, not mid-drag.
    const before = get().project;
    const clips = pruneTransitions(before);
    const project = clips === before.clips ? before : { ...before, clips };
    if (project !== before) set({ project });
    const changed = JSON.stringify(gestureBase) !== JSON.stringify(snapshot(project));
    set({
      gestureBase: null,
      ...(changed
        ? { past: [...past, gestureBase].slice(-HISTORY_LIMIT), future: [], dirty: true }
        : {}),
      selection: pruneSelection(get().selection, project),
    });
  },

  undo: () => {
    const { past, future, project } = get();
    const prev = past[past.length - 1];
    if (!prev) return;
    const next = restored(project, prev);
    set({
      project: next,
      past: past.slice(0, -1),
      future: [...future, snapshot(project)],
      dirty: true,
      selection: pruneSelection(get().selection, next),
    });
  },

  redo: () => {
    const { past, future, project } = get();
    const fwd = future[future.length - 1];
    if (!fwd) return;
    const next = restored(project, fwd);
    set({
      project: next,
      past: [...past, snapshot(project)],
      future: future.slice(0, -1),
      dirty: true,
      selection: pruneSelection(get().selection, next),
    });
  },

  patchProject: (fn) => {
    const p = get().project;
    const next: Project = { ...p, settings: { ...p.settings }, media: p.media.map((m) => ({ ...m })) };
    fn(next);
    set({ project: next, dirty: true });
  },

  removeMedia: (ids) => {
    if (get().project.clips.some((c) => ids.has(c.mediaId))) get().edit((d) => void (d.clips = d.clips.filter((c) => !ids.has(c.mediaId))));
    for (const m of get().project.media) if (ids.has(m.id)) removedMedia.set(m.id, m);
    get().patchProject((p) => void (p.media = p.media.filter((m) => !ids.has(m.id))));
    const gone = (id: string | null) => (id && ids.has(id) ? null : id);
    set((s) => ({ selectedMediaId: gone(s.selectedMediaId), mediaSelection: s.mediaSelection.filter((id) => !ids.has(id)), hoverMediaId: gone(s.hoverMediaId), previewMediaId: gone(s.previewMediaId) }));
  },

  addMedia: (m) => get().patchProject((p) => void p.media.push(m)),

  updateMedia: (id, patch) => {
    const p = get().project;
    const removed = removedMedia.get(id);
    if (removed) removedMedia.set(id, { ...removed, ...patch });
    if (!p.media.some((m) => m.id === id)) return;
    set({ project: { ...p, media: p.media.map((m) => (m.id === id ? { ...m, ...patch } : m)) } });
  },

  loadProject: (p, path) => {
    removedMedia.clear();
    set({
      project: p,
      projectPath: path,
      dirty: false,
      past: [],
      future: [],
      selection: [],
      selectedMediaId: null,
      mediaSelection: [],
      folderId: null,
      activeTrackId: null,
      playhead: 0,
      playing: false,
    });
  },

  markSaved: (path) => set({ projectPath: path, dirty: false }),

  setPage: (page) => set({ page }),
  setTool: (tool) => set({ tool }),
  setSnapping: (snapping) => set({ snapping }),
  setRipple: (ripple) => {
    try {
      localStorage.setItem("videoedit.ripple", ripple ? "1" : "0");
    } catch {
      // Remembering is a convenience only.
    }
    set({ ripple });
  },
  setSelection: (selection) => set({ selection }),
  selectMedia: (id) => set({ selectedMediaId: id, mediaSelection: id ? [id] : [] }),
  setMediaSelection: (mediaSelection, last) => set({ mediaSelection, selectedMediaId: last }),
  openFolder: (folderId) => set({ folderId, selectedMediaId: null, mediaSelection: [], hoverMediaId: null }),
  setActiveTrack: (activeTrackId) => set({ activeTrackId }),
  setPlayhead: (t) => set({ playhead: Math.max(0, t) }),
  setPlaying: (playing, playRate = 1) => set({ playing, playRate }),
  setLastAutosave: (lastAutosave) => set({ lastAutosave }),
  setZoom: (z) => set({ zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) }),
  setMediaDrag: (mediaDrag) => set({ mediaDrag }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setOutputFormat: (outputFormat) => set({ outputFormat }),
  setViewOutput: (viewOutput) => set({ viewOutput }),
  setViewerPopout: (viewerPopout) => set({ viewerPopout }),
  setSketching: (sketching, tool) => set({ sketching, sketchTool: tool ?? null }),
  setSilenceFor: (silenceFor) => set({ silenceFor }),
  setCinema: (cinema) => set({ cinema }),
  setDrawingArea: (drawingArea, open = false) => set({ drawingArea, drawingOpen: drawingArea && open, ...(drawingArea ? { drawingLine: null } : {}) }),
  setDrawingLine: (drawingLine) => set({ drawingLine, ...(drawingLine ? { drawingArea: false } : {}) }),
  setNotesVisible: (notesVisible) => set({ notesVisible }),
  setNotesPeek: (notesPeek) => set({ notesPeek }),
  setClipEditor: (clipEditor) => set({ clipEditor }),
  setHoverMediaId: (hoverMediaId) => set({ hoverMediaId }),
  setPreviewMediaId: (previewMediaId) => set({ previewMediaId }),
  setHelp: (help) => set({ help }),

  toast: (kind, text) => {
    const id = uid();
    set({ toasts: [...get().toasts, { id, kind, text }] });
    setTimeout(() => get().dismissToast(id), kind === "error" ? 9000 : 4000);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));
