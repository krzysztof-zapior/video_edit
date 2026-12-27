// Pointer gestures on timeline clips: move, trim, ripple, roll, slip and blade.
import { beyondLanes, laneAt } from "../../lib/mediaDrag";
import {
  expandLinked,
  findRollPairs,
  findTrack,
  addTrack,
  moveClips,
  removeTrack,
  rippleFollowers,
  rippleTrim,
  rollEdit,
  settleClips,
  slipClips,
  splitClips,
  trimClips,
  tracksOf,
  type ClipPlacement,
  type TrimOrigin,
} from "edit-shared/model/ops";
import { clipEnd, frameRound } from "edit-shared/model/time";
import type { Clip, Project } from "edit-shared/model/project";
import { useEditor, type Tool } from "../../store/editor";

export type Hit =
  | "move"
  | "trim-left"
  | "trim-right"
  | "ripple-left"
  | "ripple-right"
  | "roll-left"
  | "roll-right"
  | "slip"
  | "fade-in"
  | "fade-out"
  | "blade";

/** Width of the grab zone at clip edges, px. */
export const EDGE_PX = 7;
/** Within this distance of a cut between two clips, the trim tool rolls instead of rippling. */
const ROLL_PX = 4;

export const HIT_CURSOR: Record<Hit, string> = {
  move: "grab",
  "trim-left": "w-resize",
  "trim-right": "e-resize",
  "ripple-left": "w-resize",
  "ripple-right": "e-resize",
  "roll-left": "col-resize",
  "roll-right": "col-resize",
  slip: "ew-resize",
  "fade-in": "ew-resize",
  "fade-out": "ew-resize",
  blade: "crosshair",
};

/** Height of the strip along a clip's top edge where fade handles live, px. */
const FADE_ZONE_PX = 11;

/** Decides what a press at (`localX`, `localY`) px inside a clip `width` px wide would do. */
export function hitTest(p: Project, tool: Tool, clip: Clip, localX: number, localY: number, width: number): Hit {
  if (tool === "blade") return "blade";
  if (localY < FADE_ZONE_PX && width > 24) {
    const zoom = useEditor.getState().zoom;
    const inX = (clip.fadeIn ?? 0) * zoom;
    const outX = width - (clip.fadeOut ?? 0) * zoom;
    if (Math.abs(localX - inX) <= 7) return "fade-in";
    if (Math.abs(localX - outX) <= 7) return "fade-out";
  }
  const edges = width > EDGE_PX * 3;
  const left = edges && localX < EDGE_PX;
  const right = edges && localX > width - EDGE_PX;
  if (tool === "select") return left ? "trim-left" : right ? "trim-right" : "move";
  if (left) return localX < ROLL_PX && findRollPairs(p, clip.id, "left") ? "roll-left" : "ripple-left";
  if (right) return width - localX < ROLL_PX && findRollPairs(p, clip.id, "right") ? "roll-right" : "ripple-right";
  return "slip";
}

export interface GestureContext {
  /** Nearest snap target for a time, or null; ignores clips in `exclude`. */
  snapTime: (t: number, exclude: Set<string>) => number | null;
  setSnapLine: (t: number | null) => void;
}

const st = useEditor.getState;

let dragging = false;
/** A clip is being dragged: the timeline must not scroll away under it (playhead follow). */
export const clipDragActive = () => dragging;

/** Runs `onMove` for each pointer move until release, then `onUp`. */
function track(onMove: (ev: PointerEvent) => void, onUp: () => void) {
  const move = (ev: PointerEvent) => onMove(ev);
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    onUp();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

function trimOrigins(p: Project, ids: Set<string>) {
  const originals = new Map<string, TrimOrigin>();
  for (const c of p.clips) if (ids.has(c.id)) originals.set(c.id, { start: c.start, in: c.in, out: c.out });
  return originals;
}

/** Snaps a time to a snap point, or else to the frame grid; returns the adjustment. */
function snapAdjust(ctx: GestureContext, time: number, exclude: Set<string>, fps: number) {
  const s = ctx.snapTime(time, exclude);
  ctx.setSnapLine(s);
  return (s ?? frameRound(time, fps)) - time;
}

export function startClipGesture(e: React.PointerEvent, clip: Clip, hit: Hit, ctx: GestureContext) {
  const p = st().project;
  const track_ = findTrack(p, clip.trackId);
  if (!track_ || track_.locked) return;
  const fps = p.settings.fps;
  const minDur = 1 / fps;
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const startX = e.clientX;
  // Measured on the timeline, not the screen: it may scroll during the drag.
  const scroller = (e.currentTarget as HTMLElement).closest<HTMLElement>(".timeline-scroll");
  const startScroll = scroller?.scrollLeft ?? 0;
  const dt = (ev: PointerEvent) => (ev.clientX - startX + (scroller?.scrollLeft ?? 0) - startScroll) / st().zoom;

  if (hit === "blade") {
    const time = frameRound(clip.start + (e.clientX - rect.left) / st().zoom, fps);
    st().edit((d) => void splitClips(d, time, expandLinked(d, [clip.id])));
    return;
  }

  // Selection: Ctrl/Shift toggles; a plain press keeps a multi-selection containing the clip.
  let sel = new Set(st().selection);
  const group = e.altKey ? new Set([clip.id]) : expandLinked(p, [clip.id]);
  if (e.ctrlKey || e.shiftKey) {
    const has = sel.has(clip.id);
    group.forEach((id) => (has ? sel.delete(id) : sel.add(id)));
  } else if (!sel.has(clip.id) || hit !== "move") {
    sel = group;
  }
  st().setSelection([...sel]);
  if (!sel.has(clip.id)) return;

  // Edits on one edge act on the clip and its linked partners (Alt: this clip only).
  const ids = e.altKey ? new Set([clip.id]) : expandLinked(p, [clip.id]);
  const origEnd = clipEnd(clip);
  let moved = false;
  st().beginGesture();
  dragging = true;
  const finish = () => {
    dragging = false;
    ctx.setSnapLine(null);
    st().endGesture();
  };

  switch (hit) {
    case "trim-left":
    case "trim-right": {
      const edge = hit === "trim-left" ? "left" : "right";
      const originals = trimOrigins(p, ids);
      track((ev) => {
        let delta = dt(ev);
        const edgeTime = (edge === "left" ? clip.start : origEnd) + delta;
        delta += snapAdjust(ctx, edgeTime, ids, fps);
        st().editTransient((d) => trimClips(d, originals, edge, delta, minDur));
      }, finish);
      return;
    }

    case "ripple-left":
    case "ripple-right": {
      const edge = hit === "ripple-left" ? "left" : "right";
      const originals = trimOrigins(p, ids);
      const followers = rippleFollowers(p, ids);
      const exclude = new Set([...ids, ...followers.keys()]);
      track((ev) => {
        let delta = dt(ev);
        if (edge === "right") delta += snapAdjust(ctx, origEnd + delta, exclude, fps);
        else delta = frameRound(delta, fps);
        st().editTransient((d) => rippleTrim(d, originals, edge, delta, minDur, followers));
      }, finish);
      return;
    }

    case "roll-left":
    case "roll-right": {
      const pairs = findRollPairs(p, clip.id, hit === "roll-left" ? "left" : "right") ?? [];
      const pairIds = new Set(pairs.flatMap((x) => [x.left, x.right]));
      const originals = trimOrigins(p, pairIds);
      const cut = hit === "roll-left" ? clip.start : origEnd;
      track((ev) => {
        let delta = dt(ev);
        delta += snapAdjust(ctx, cut + delta, pairIds, fps);
        st().editTransient((d) => rollEdit(d, pairs, originals, delta, minDur));
      }, finish);
      return;
    }

    case "fade-in":
    case "fade-out": {
      // Fades belong to this clip alone, even when it is linked.
      st().setSelection([clip.id]);
      const key = hit === "fade-in" ? "fadeIn" : "fadeOut";
      const other = hit === "fade-in" ? "fadeOut" : "fadeIn";
      const start0 = clip[key] ?? 0;
      const len = clip.out - clip.in;
      track((ev) => {
        // Handles move inward: right for a fade-in, left for a fade-out.
        const d = hit === "fade-in" ? dt(ev) : -dt(ev);
        const v = Math.min(Math.max(0, frameRound(start0 + d, fps)), len - (clip[other] ?? 0));
        st().editTransient((p) => {
          const c = p.clips.find((x) => x.id === clip.id);
          if (c) c[key] = v > 0 ? v : undefined;
        });
      }, finish);
      return;
    }

    case "slip": {
      const originals = trimOrigins(p, ids);
      track((ev) => {
        // Content follows the pointer: dragging right reveals earlier material.
        const delta = frameRound(-dt(ev), fps);
        st().editTransient((d) => slipClips(d, originals, delta));
      }, finish);
      return;
    }

    case "move": {
      const originals = new Map<string, ClipPlacement>();
      // Linked partners go along even when only one side was selected (e.g. a rubber band over
      // the video track alone), so sound never slips out of sync; Alt moves just the selection.
      const moving = e.altKey ? sel : expandLinked(p, sel);
      for (const c of p.clips) {
        if (moving.has(c.id) && !findTrack(p, c.trackId)?.locked) originals.set(c.id, { start: c.start, trackId: c.trackId });
      }
      const len = clip.out - clip.in;
      const lanes = p.tracks.filter((x) => x.kind === track_.kind);
      const fromLane = lanes.findIndex((x) => x.id === track_.id);
      const moveIds = new Set(originals.keys());
      /** Track added by dragging past the outermost lane; dropped again if the clips leave it. */
      let created: string | null = null;
      track(
        (ev) => {
          if (!moved && Math.abs(ev.clientX - startX) < 3 && Math.abs(ev.clientY - e.clientY) < 3) return;
          moved = true;
          let delta = dt(ev);
          // Snap whichever edge is closer to a target.
          const a = ctx.snapTime(clip.start + delta, moveIds);
          const b = ctx.snapTime(clip.start + delta + len, moveIds);
          const da = a === null ? Infinity : Math.abs(a - (clip.start + delta));
          const db = b === null ? Infinity : Math.abs(b - (clip.start + delta + len));
          if (da !== Infinity || db !== Infinity) {
            delta += da <= db ? a! - (clip.start + delta) : b! - (clip.start + delta + len);
            ctx.setSnapLine(da <= db ? a : b);
          } else {
            delta = frameRound(clip.start + delta, fps) - clip.start;
            ctx.setSnapLine(null);
          }
          const hitLane = laneAt(ev.clientX, ev.clientY);
          let added = false;
          if (!created && !hitLane && beyondLanes(track_.kind, ev.clientX, ev.clientY) !== null) {
            st().editTransient((d) => void (created = addTrack(d, track_.kind).id));
            added = true;
          }
          const current = tracksOf(st().project, track_.kind);
          // The new lane is drawn only after this event, so right after adding it the pointer counts as on it.
          const onNew = !!created && (added || hitLane?.trackId === created || (!hitLane && beyondLanes(track_.kind, ev.clientX, ev.clientY) !== null));
          const leaving = created && !onNew ? created : null;
          const lanesNow = leaving ? current.filter((x) => x.id !== leaving) : current;
          const to = onNew ? current.findIndex((x) => x.id === created) : hitLane ? lanesNow.findIndex((x) => x.id === hitLane.trackId) : -1;
          if (leaving) created = null;
          st().editTransient((d) => {
            if (leaving) {
              // Clips go back home first: removing the track would take whatever is on it along.
              moveClips(d, originals, delta, 0, track_.kind);
              removeTrack(d, leaving);
            }
            moveClips(d, originals, delta, to >= 0 ? to - fromLane : 0, track_.kind);
          });
        },
        () => {
          if (moved) st().editTransient((d) => settleClips(d, moveIds, st().ripple));
          finish();
        },
      );
      return;
    }
  }
}
