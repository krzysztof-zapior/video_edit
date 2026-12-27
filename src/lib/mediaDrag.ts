// Pointer-driven drag of media from the pool onto timeline lanes. HTML5 drag and
// drop is unavailable because Tauri's native file drop owns those events.
import i18n from "../i18n";
import { addTrack, findMedia, tracksOf } from "edit-shared/model/ops";
import type { TrackKind } from "edit-shared/model/project";
import { moveFolder, moveMedia } from "../model/folders";
import { useEditor } from "../store/editor";
import { placeMedia, SHAPE_PREFIX, TITLE_PREFIX } from "./commands";

export interface LaneHit {
  trackId: string;
  time: number;
}

/** Finds the timeline lane under a viewport point and the time it corresponds to. */
export function laneAt(x: number, y: number): LaneHit | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-lane-track]");
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  const zoom = useEditor.getState().zoom;
  return { trackId: el.dataset.laneTrack!, time: Math.max(0, (x - rect.left) / zoom) };
}

/**
 * Above the top video track (over the ruler) or below the last audio track: where
 * dragging adds a new track. Returns the time under the pointer.
 */
export function beyondLanes(kind: TrackKind, x: number, y: number): number | null {
  const { project, zoom } = useEditor.getState();
  const lanes = tracksOf(project, kind);
  const edge = lanes[lanes.length - 1];
  const el = edge && document.querySelector<HTMLElement>(`[data-lane-track="${edge.id}"]`);
  const view = el?.closest<HTMLElement>(".timeline-scroll")?.getBoundingClientRect();
  if (!el || !view) return null;
  const r = el.getBoundingClientRect();
  if (x < Math.max(r.left, view.left) || x > view.right) return null;
  const outside = kind === "video" ? y < r.top && y >= view.top : y > r.bottom && y <= view.bottom;
  return outside ? Math.max(0, (x - r.left) / zoom) : null;
}

/** Resolves a drop time, snapping to clip edges and the playhead when enabled. */
export type DropResolver = (hit: LaneHit, mediaId: string) => LaneHit;
let dropResolver: DropResolver = (hit) => hit;
export const setDropResolver = (fn: DropResolver) => void (dropResolver = fn);

/** Marks a folder of the library being dragged, in place of a media id. */
export const FOLDER_PREFIX = "folder:";

/** Library folder under a viewport point that takes drops ("" = the top level), or null. */
export function folderAt(x: number, y: number): string | null {
  return document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-folder-drop]")?.dataset.folderDrop ?? null;
}

function dropIntoFolder(dragged: string, into: string | null) {
  const { mediaSelection, patchProject } = useEditor.getState();
  patchProject((p) => {
    if (dragged.startsWith(FOLDER_PREFIX)) moveFolder(p, dragged.slice(FOLDER_PREFIX.length), into);
    // A file dragged from a selection takes the whole selection along.
    else moveMedia(p, mediaSelection.includes(dragged) ? mediaSelection : [dragged], into);
  });
}

export function startMediaDrag(e: React.PointerEvent, mediaId: string) {
  if (e.button !== 0) return;
  const sx = e.clientX;
  const sy = e.clientY;
  let dragging = false;
  const st = useEditor.getState;

  const move = (ev: PointerEvent) => {
    if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
    dragging = true;
    st().setMediaDrag({ mediaId, x: ev.clientX, y: ev.clientY, insert: ev.ctrlKey });
  };
  const up = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    if (!dragging) return;
    st().setMediaDrag(null);
    const isFolder = mediaId.startsWith(FOLDER_PREFIX);
    const folder = folderAt(ev.clientX, ev.clientY);
    if (folder !== null && (isFolder || findMedia(st().project, mediaId))) return dropIntoFolder(mediaId, folder || null);
    if (isFolder) return;
    const hit = laneAt(ev.clientX, ev.clientY);
    // Dropped above the top video track or below the last audio track: on a new track.
    const media = findMedia(st().project, mediaId);
    const kind: TrackKind | null = mediaId.startsWith(TITLE_PREFIX) || mediaId.startsWith(SHAPE_PREFIX) ? "video" : media ? (media.kind === "audio" ? "audio" : "video") : null;
    const time = !hit && kind ? beyondLanes(kind, ev.clientX, ev.clientY) : null;
    if (kind && time !== null) {
      let trackId = "";
      st().edit((d) => void (trackId = addTrack(d, kind).id));
      placeMedia(mediaId, trackId, time);
      return;
    }
    if (hit) {
      const resolved = dropResolver(hit, mediaId);
      // Ctrl inserts across tracks; otherwise the "Push aside" switch decides.
      if (!placeMedia(mediaId, resolved.trackId, resolved.time, ev.ctrlKey ? "insert" : undefined)) {
        st().toast("error", i18n.t("timeline.incompatibleTrack"));
      }
    }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
