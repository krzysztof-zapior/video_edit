import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  cmdRemoveTrack,
  cmdNormalize,
  cmdAddNote,
  cmdAddTransition,
  cmdDuplicate,
  cmdOpenClipEditor,
  cmdCloseGap,
  cmdRemoveTransition,
  SHAPE_PREFIX,
  TITLE_PREFIX,
  TRANSITION_PREFIX,
  EFFECT_PREFIX,
  clipAt,
  cmdCopy,
  cmdCut,
  cmdDeleteSelection,
  cmdMarkClip,
  cmdPaste,
  cmdSplitAtPlayhead,
  cmdToggleDisabled,
  cmdToggleLink,
  hasClipboard,
} from "../../lib/commands";
import { laneAt, setDropResolver } from "../../lib/mediaDrag";
import { DEFAULT_TITLE_DURATION } from "../../model/titles";
import { DEFAULT_SHAPE_DURATION } from "../../model/shapes";
import { nearestCut, transitionWindow } from "edit-shared/model/transitions";
import { notesOnClip, type PlacedNote } from "../../model/notes";
import {
  addTrack,
  defaultClipLength,
  expandLinked,
  findClip,
  gapAt,
  nearestSnap,
  projectDuration,
  snapPoints,
} from "edit-shared/model/ops";
import { clipEnd } from "edit-shared/model/time";
import type { Clip, MediaItem, Track } from "edit-shared/model/project";
import { MAX_ZOOM, MIN_ZOOM, useEditor, type Tool } from "../../store/editor";
import { ContextMenu, type MenuState } from "edit-shared/ContextMenu";
import { useNoteActions } from "../useNoteActions";
import { Icon, type IconName } from "edit-shared/Icon";
import { ClipView } from "./ClipView";
import { clipDragActive, HIT_CURSOR, hitTest, startClipGesture, type GestureContext } from "./gestures";
import { useRecorder } from "../../engine/recorder";
import { RecordControl } from "./RecordControl";
import { RecordingBlock } from "./RecordingBlock";
import { Ruler } from "./Ruler";
import { TrackHeader } from "./TrackHeader";

export const HEADER_WIDTH = 176;
export const RULER_HEIGHT = 30;
const TRACK_HEIGHT = { video: 62, audio: 50 } as const;
/** Extra strip above each track's clips where note flags are drawn. */
const NOTE_BAND = 20;
const SNAP_PX = 8;
/** Empty space kept after the last clip, seconds. */
const TAIL = 30;

/** Video tracks are listed top-down from the highest layer, then audio tracks. */
function orderedTracks(tracks: Track[]) {
  return [...tracks.filter((t) => t.kind === "video").reverse(), ...tracks.filter((t) => t.kind === "audio")];
}

const TOOLS: { id: Tool; icon: IconName; key: string }[] = [
  { id: "select", icon: "cursor", key: "A" },
  { id: "trim", icon: "trim", key: "T" },
  { id: "blade", icon: "blade", key: "B" },
];

interface Marquee {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function Timeline() {
  const { t } = useTranslation();
  const tracks = useEditor((s) => s.project.tracks);
  const clips = useEditor((s) => s.project.clips);
  const media = useEditor((s) => s.project.media);
  const markIn = useEditor((s) => s.project.markIn);
  const markOut = useEditor((s) => s.project.markOut);
  const zoom = useEditor((s) => s.zoom);
  const tool = useEditor((s) => s.tool);
  const snapping = useEditor((s) => s.snapping);
  const ripple = useEditor((s) => s.ripple);
  const selection = useEditor((s) => s.selection);
  const activeTrackId = useEditor((s) => s.activeTrackId);
  const mediaDrag = useEditor((s) => s.mediaDrag);
  const duration = useEditor((s) => projectDuration(s.project));
  const st = useEditor.getState;

  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ left: 0, width: 1000 });
  const [snapLine, setSnapLine] = useState<number | null>(null);
  const [marquee, setMarquee] = useState<Marquee | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  const notesVisible = useEditor((s) => s.notesVisible);
  const notesPeek = useEditor((s) => s.notesPeek);
  const project = useEditor((s) => s.project);
  const notesOn = notesVisible || notesPeek;
  const rowHeight = useCallback((track: Track) => (track.height ?? TRACK_HEIGHT[track.kind]) + (notesOn ? NOTE_BAND : 0), [notesOn]);

  const rows = useMemo(() => orderedTracks(tracks), [tracks]);
  const rowTops = useMemo(() => {
    let y = RULER_HEIGHT;
    return rows.map((r) => {
      const top = y;
      y += rowHeight(r);
      return top;
    });
  }, [rows, rowHeight]);
  // Flags for every note on every clip, grouped by track.
  const notesByTrack = useMemo(() => {
    const map = new Map<string, TrackNote[]>();
    if (!notesOn) return map;
    for (const clip of project.clips) {
      for (const n of notesOnClip(project, clip)) {
        const list = map.get(clip.trackId) ?? [];
        list.push({ ...n, clipId: clip.id });
        map.set(clip.trackId, list);
      }
    }
    for (const list of map.values()) list.sort((a, b) => a.time - b.time);
    return map;
  }, [project, notesOn]);
  const openEditor = useCallback((clip: Clip) => cmdOpenClipEditor(clip.id), []);
  // A recording may run past the last clip.
  const recordedTo = useRecorder((s) => s.extent);
  const contentWidth = Math.max((Math.max(duration, recordedTo) + TAIL) * zoom, scroll.width - HEADER_WIDTH);
  const selected = useMemo(() => new Set(selection), [selection]);
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);

  useLayoutEffect(() => {
    const el = scrollRef.current!;
    const update = () => setScroll({ left: el.scrollLeft, width: el.clientWidth });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const snapTime = useCallback(
    (time: number, exclude: Set<string>, toPlayhead = true) => {
      if (!st().snapping) return null;
      return nearestSnap(time, snapPoints(st().project, exclude, toPlayhead ? st().playhead : 0), SNAP_PX / st().zoom);
    },
    [st],
  );
  const gesture: GestureContext = useMemo(() => ({ snapTime, setSnapLine }), [snapTime]);

  // Media dropped from the pool snaps like clips do.
  useEffect(() => {
    setDropResolver((hit) => ({ ...hit, time: snapTime(hit.time, new Set()) ?? hit.time }));
  }, [snapTime]);

  // However the zoom is changed (keys, buttons, slider, wheel), the playhead keeps its place on the
  // screen; one that was out of sight comes to the middle. Its place is noted before the content is
  // resized, because a narrower timeline moves the scroll position by itself.
  const anchor = useRef<number | null>(null);
  useEffect(
    () =>
      useEditor.subscribe((s, prev) => {
        const el = scrollRef.current;
        if (s.zoom === prev.zoom || !el || anchor.current !== null) return;
        const viewW = el.clientWidth - HEADER_WIDTH;
        const x = prev.playhead * prev.zoom - el.scrollLeft;
        anchor.current = x >= 0 && x <= viewW ? x : viewW / 2;
      }),
    [],
  );
  useLayoutEffect(() => {
    const el = scrollRef.current!;
    if (anchor.current === null) return;
    // Scroll positions are whole pixels, cut down: unrounded, the playhead would creep with every step.
    el.scrollLeft = Math.max(0, Math.round(st().playhead * zoom - anchor.current));
    anchor.current = null;
    setScroll({ left: el.scrollLeft, width: el.clientWidth });
  }, [zoom, st]);

  useEffect(() => {
    const el = scrollRef.current!;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.altKey) return;
      e.preventDefault();
      st().setZoom(st().zoom * Math.pow(1.0015, -e.deltaY));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [st]);

  // Keep the playhead in view: while playing, and when it jumps out of sight (Home, End, edit points).
  useEffect(
    () =>
      useEditor.subscribe((s, prev) => {
        if (s.playhead === prev.playhead) return;
        // Not while something is dragged over the timeline: it would slide away under the pointer.
        if (s.playing && (clipDragActive() || s.mediaDrag)) return;
        const el = scrollRef.current;
        if (!el) return;
        const x = s.playhead * s.zoom;
        const viewW = el.clientWidth - HEADER_WIDTH;
        if (s.playing) {
          if (x > el.scrollLeft + viewW - 40 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - (s.playRate < 0 ? viewW - 60 : 60));
        } else if (x < el.scrollLeft || x > el.scrollLeft + viewW) el.scrollLeft = Math.max(0, x - viewW / 3);
      }),
    [],
  );

  const fitToWindow = useCallback(() => {
    const el = scrollRef.current!;
    const d = projectDuration(st().project);
    st().setZoom(d > 0 ? (el.clientWidth - HEADER_WIDTH - 40) / d : 60);
    // From the start, wherever the playhead is.
    if (anchor.current !== null) anchor.current = Infinity;
    el.scrollLeft = 0;
  }, [st]);
  // Notes panel: bring a time into view.
  useEffect(() => {
    const onReveal = (e: Event) => {
      const el = scrollRef.current;
      const time = (e as CustomEvent<number>).detail;
      if (!el) return;
      const x = time * st().zoom;
      const viewW = el.clientWidth - HEADER_WIDTH;
      if (x < el.scrollLeft || x > el.scrollLeft + viewW - 40) el.scrollLeft = Math.max(0, x - viewW / 3);
    };
    window.addEventListener("videoedit:reveal-time", onReveal);
    return () => window.removeEventListener("videoedit:reveal-time", onReveal);
  }, [st]);

  useEffect(() => {
    const onFit = () => fitToWindow();
    window.addEventListener("videoedit:fit-timeline", onFit);
    return () => window.removeEventListener("videoedit:fit-timeline", onFit);
  }, [fitToWindow]);

  const onClipPointerDown = useCallback(
    (e: React.PointerEvent, clip: Clip) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const hit = hitTest(st().project, st().tool, clip, e.clientX - rect.left, e.clientY - rect.top, rect.width);
      startClipGesture(e, clip, hit, gesture);
    },
    [gesture, st],
  );

  const onClipHover = useCallback(
    (e: React.PointerEvent, clip: Clip) => {
      if (e.buttons) return;
      const el = e.currentTarget as HTMLElement;
      const rect = el.getBoundingClientRect();
      el.style.cursor = HIT_CURSOR[hitTest(st().project, st().tool, clip, e.clientX - rect.left, e.clientY - rect.top, rect.width)];
    },
    [st],
  );

  const onClipContextMenu = useCallback(
    (e: React.MouseEvent, clip: Clip) => {
      e.preventDefault();
      e.stopPropagation();
      const p = st().project;
      if (!st().selection.includes(clip.id)) st().setSelection([...expandLinked(p, [clip.id])]);
      const sel = st().selection.map((id) => findClip(p, id)).filter((c): c is Clip => !!c);
      const linked = sel.length > 0 && sel.every((c) => c.linkId);
      const disabled = sel.length > 0 && sel.every((c) => c.disabled);
      setMenu({
        x: e.clientX,
        y: e.clientY,
        items: [
          { label: t("notes.editClip"), shortcut: "F2", action: () => cmdOpenClipEditor(clip.id) },
          { label: t("notes.add"), shortcut: "M", action: cmdAddNote },
          "separator",
          { label: t("menu.cut"), shortcut: "Ctrl+X", action: cmdCut },
          { label: t("menu.copy"), shortcut: "Ctrl+C", action: () => void cmdCopy() },
          { label: t("menu.paste"), shortcut: "Ctrl+V", action: () => cmdPaste(), disabled: !hasClipboard() },
          { label: t("menu.duplicate"), shortcut: "Ctrl+D", action: cmdDuplicate },
          { label: t("audio.normalize"), action: () => void cmdNormalize(st().selection) },
          { label: t("silence.menu"), action: () => st().setSilenceFor([...st().selection]) },
          "separator",
          { label: t("timeline.split"), shortcut: "Ctrl+B", action: cmdSplitAtPlayhead },
          { label: t("timeline.delete"), shortcut: "Del", action: () => cmdDeleteSelection(false) },
          { label: t("timeline.rippleDelete"), shortcut: "Shift+Del", action: () => cmdDeleteSelection(true) },
          "separator",
          { label: t(linked ? "timeline.unlink" : "timeline.link"), shortcut: "Ctrl+Alt+L", action: cmdToggleLink },
          { label: t(disabled ? "timeline.enableClip" : "timeline.disableClip"), shortcut: "D", action: cmdToggleDisabled },
          { label: t("timeline.markClip"), shortcut: "X", action: cmdMarkClip },
          "separator",
          { label: t("transition.add"), shortcut: "Ctrl+T", action: () => cmdAddTransition() },
          ...(clip.transitionOut ? [{ label: t("transition.remove"), action: () => cmdRemoveTransition(clip.id) }] : []),
        ],
      });
    },
    [st, t],
  );

  const gridPoint = (e: { clientX: number; clientY: number }) => {
    const rect = gridRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  /** Empty lane area: rubber-band selection (or deselect on a plain click). */
  const onLanePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const additive = e.ctrlKey || e.shiftKey;
    const base = additive ? new Set(st().selection) : new Set<string>();
    if (!additive) st().setSelection([]);
    const a = gridPoint(e);
    let active = false;
    const move = (ev: PointerEvent) => {
      const b = gridPoint(ev);
      if (!active && Math.hypot(b.x - a.x, b.y - a.y) < 4) return;
      active = true;
      const m = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
      setMarquee(m);
      const t0 = (m.x0 - HEADER_WIDTH) / st().zoom;
      const t1 = (m.x1 - HEADER_WIDTH) / st().zoom;
      const hitTracks = new Set(rows.filter((r, i) => rowTops[i] < m.y1 && rowTops[i] + rowHeight(r) > m.y0).map((r) => r.id));
      const ids = new Set(base);
      for (const c of st().project.clips) {
        if (hitTracks.has(c.trackId) && c.start < t1 && clipEnd(c) > t0) ids.add(c.id);
      }
      st().setSelection([...ids]);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setMarquee(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onLaneContextMenu = (e: React.MouseEvent, track: Track) => {
    e.preventDefault();
    const time = Math.max(0, (gridPoint(e).x - HEADER_WIDTH) / st().zoom);
    const gap = gapAt(st().project, track.id, time);
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: t("menu.pasteHere"), action: () => cmdPaste(time), disabled: !hasClipboard() },
        { label: t("timeline.closeGap"), action: () => cmdCloseGap(track.id, time), disabled: !gap || track.locked },
      ],
    });
  };

  const seekFromPointer = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const el = scrollRef.current!;
    const rect = el.getBoundingClientRect();
    const fps = st().project.settings.fps;
    const apply = (x: number) => {
      const time = Math.max(0, (x - rect.left - HEADER_WIDTH + el.scrollLeft) / st().zoom);
      // Not to itself: the playhead would stick where it is and then jump.
      st().setPlayhead(snapTime(time, new Set(), false) ?? Math.round(time * fps) / fps);
    };
    apply(e.clientX);
    const move = (ev: PointerEvent) => apply(ev.clientX);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Ghost of the clip a pool drag would create.
  const dropHit = mediaDrag ? laneAt(mediaDrag.x, mediaDrag.y) : null;
  const dragMedia = mediaDrag ? mediaById.get(mediaDrag.mediaId) : undefined;
  let ghost: Ghost | null = null;
  const dragId = mediaDrag?.mediaId ?? "";
  if (dropHit && (dragId.startsWith(TITLE_PREFIX) || dragId.startsWith(SHAPE_PREFIX))) {
    const track = tracks.find((x) => x.id === dropHit.trackId);
    const time = snapTime(dropHit.time, new Set()) ?? dropHit.time;
    const len = dragId.startsWith(SHAPE_PREFIX) ? DEFAULT_SHAPE_DURATION : DEFAULT_TITLE_DURATION;
    ghost = { trackId: dropHit.trackId, left: time * zoom, width: len * zoom, ok: track?.kind === "video" && !track.locked, insert: false };
  } else if (dropHit && dragId.startsWith(EFFECT_PREFIX)) {
    const target = clipAt(st().project, dropHit.trackId, dropHit.time);
    const track = tracks.find((x) => x.id === dropHit.trackId);
    ghost = target
      ? { trackId: dropHit.trackId, left: target.start * zoom, width: (target.out - target.in) * zoom, ok: track?.kind === "video", insert: false }
      : { trackId: dropHit.trackId, left: dropHit.time * zoom - 4, width: 8, ok: false, insert: false };
  } else if (dropHit && dragId.startsWith(TRANSITION_PREFIX)) {
    const cut = nearestCut(st().project, dropHit.time, Math.max(1, 20 / zoom), dropHit.trackId);
    const d = cut?.clip.transitionOut?.duration ?? 1;
    ghost = cut
      ? { trackId: dropHit.trackId, left: (cut.time - d / 2) * zoom, width: d * zoom, ok: true, insert: false }
      : { trackId: dropHit.trackId, left: dropHit.time * zoom - 4, width: 8, ok: false, insert: false };
  } else if (dropHit && dragMedia && mediaDrag) {
    const time = snapTime(dropHit.time, new Set()) ?? dropHit.time;
    const track = tracks.find((x) => x.id === dropHit.trackId);
    const ok = !!track && !track.locked && (track.kind === "audio") === (dragMedia.kind === "audio");
    ghost = {
      trackId: dropHit.trackId,
      left: time * zoom,
      width: Math.max(4, defaultClipLength(dragMedia) * zoom),
      ok,
      insert: mediaDrag.insert,
    };
  }

  const zoomBy = (f: number) => st().setZoom(st().zoom * f);
  const firstAudio = rows.findIndex((r) => r.kind === "audio");
  const hasRange = markIn !== undefined || markOut !== undefined;
  const rangeFrom = markIn ?? 0;
  const rangeTo = markOut ?? Math.max(duration, rangeFrom);

  return (
    <section className="panel timeline">
      <div className="timeline-toolbar">
        <div className="toolbar-group">
          {TOOLS.map((tl) => (
            <button
              key={tl.id}
              className={`icon-btn ${tool === tl.id ? "active" : ""}`}
              title={`${t(`timeline.tool.${tl.id}`)} (${tl.key})`}
              onClick={() => st().setTool(tl.id)}
            >
              <Icon name={tl.icon} />
            </button>
          ))}
          <span className="sep" />
          <button className={`icon-btn ${snapping ? "active" : ""}`} title={`${t("timeline.snapping")} (N)`} onClick={() => st().setSnapping(!snapping)}>
            <Icon name="magnet" />
          </button>
          <button className={`btn small ripple-toggle ${ripple ? "active" : ""}`} title={t("timeline.rippleHint")} onClick={() => st().setRipple(!ripple)}>
            <Icon name="ripple" size={14} /> {t("timeline.ripple")}
          </button>
          <button className="icon-btn" title={`${t("timeline.split")} (Ctrl+B)`} onClick={cmdSplitAtPlayhead}>
            <Icon name="split" />
          </button>
          <button className="icon-btn" title={`${t("timeline.delete")} (Del)`} disabled={!selection.length && !hasRange} onClick={() => cmdDeleteSelection(false)}>
            <Icon name="trash" />
          </button>
          <span className="sep" />
          <button className="btn small" onClick={() => st().edit((d) => void addTrack(d, "video"))}>
            <Icon name="plus" size={12} /> {t("timeline.videoTrack")}
          </button>
          <button className="btn small" onClick={() => st().edit((d) => void addTrack(d, "audio"))}>
            <Icon name="plus" size={12} /> {t("timeline.audioTrack")}
          </button>
          <RecordControl />
          <span className="sep" />
          <button
            className={"icon-btn " + (notesVisible ? "active" : "")}
            title={t("notes.toggle")}
            onClick={() => st().setNotesVisible(!notesVisible)}
          >
            <Icon name="note" />
          </button>
          <span className="tool-hint">{t("timeline.toolHint." + tool)}</span>
        </div>
        <div className="toolbar-group right">
          <button className="icon-btn" title={t("timeline.zoomOut")} onClick={() => zoomBy(1 / 1.5)}>
            <Icon name="zoomOut" />
          </button>
          <input
            className="zoom-slider"
            type="range"
            min={Math.log(MIN_ZOOM)}
            max={Math.log(MAX_ZOOM)}
            step={0.01}
            value={Math.log(zoom)}
            onChange={(e) => st().setZoom(Math.exp(Number(e.target.value)))}
            aria-label={t("timeline.zoom")}
          />
          <button className="icon-btn" title={t("timeline.zoomIn")} onClick={() => zoomBy(1.5)}>
            <Icon name="zoomIn" />
          </button>
          <button className="icon-btn" title={`${t("timeline.fit")} (Shift+Z)`} onClick={fitToWindow}>
            <Icon name="fit" />
          </button>
        </div>
      </div>

      <div
        className={`timeline-scroll tool-${tool}`}
        ref={scrollRef}
        onScroll={(e) => setScroll({ left: e.currentTarget.scrollLeft, width: e.currentTarget.clientWidth })}
      >
        <div
          ref={gridRef}
          className="timeline-grid"
          style={{
            gridTemplateColumns: `${HEADER_WIDTH}px ${contentWidth}px`,
            // As wide as its columns: sticky track headers stay inside it however far you scroll.
            width: HEADER_WIDTH + contentWidth,
            gridTemplateRows: `${RULER_HEIGHT}px ${rows.map((r) => `${rowHeight(r)}px`).join(" ")} 1fr`,
          }}
        >
          <div className="tl-corner" />
          <Ruler width={contentWidth} scrollLeft={scroll.left} viewWidth={scroll.width - HEADER_WIDTH} onPointerDown={seekFromPointer} />

          {rows.map((track, i) => (
            <TrackRow
              key={track.id}
              track={track}
              row={i + 2}
              active={track.id === activeTrackId}
              divider={i === firstAudio}
              clips={clips}
              mediaById={mediaById}
              zoom={zoom}
              selected={selected}
              ghost={ghost?.trackId === track.id ? ghost : null}
              notes={notesOn ? notesByTrack.get(track.id) ?? [] : null}
              onClipDoubleClick={openEditor}
              onClipPointerDown={onClipPointerDown}
              onClipHover={onClipHover}
              onClipContextMenu={onClipContextMenu}
              onLanePointerDown={onLanePointerDown}
              onLaneContextMenu={(e) => onLaneContextMenu(e, track)}
              onToggle={(key) =>
                st().edit((d) => {
                  const tr = d.tracks.find((x) => x.id === track.id);
                  if (!tr) return;
                  if (key === "solo" || key === "sync") tr[key] = !tr[key] || undefined;
                  else tr[key] = !tr[key];
                })
              }
              onResizeStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const startY = e.clientY;
                const start = track.height ?? TRACK_HEIGHT[track.kind];
                st().beginGesture();
                const move = (ev: PointerEvent) => {
                  const h = Math.round(Math.min(220, Math.max(32, start + ev.clientY - startY)));
                  st().editTransient((d) => {
                    const tr = d.tracks.find((x) => x.id === track.id);
                    if (tr) tr.height = h;
                  });
                };
                const up = () => {
                  window.removeEventListener("pointermove", move);
                  window.removeEventListener("pointerup", up);
                  st().endGesture();
                };
                window.addEventListener("pointermove", move);
                window.addEventListener("pointerup", up);
              }}
              onRemove={() => void cmdRemoveTrack(track.id)}
              canRemove={tracks.filter((x) => x.kind === track.kind).length > 1}
            />
          ))}
          <div className="tl-filler-head" style={{ gridRow: rows.length + 2 }} />
          <div className="tl-filler" style={{ gridRow: rows.length + 2 }} onPointerDown={onLanePointerDown} />

          {hasRange && (
            <div
              className="mark-range"
              style={{ left: HEADER_WIDTH + rangeFrom * zoom, width: Math.max(1, (rangeTo - rangeFrom) * zoom) }}
            />
          )}
          <Playhead zoom={zoom} />
          {snapLine !== null && <div className="snap-line" style={{ left: HEADER_WIDTH + snapLine * zoom }} />}
          {marquee && (
            <div
              className="marquee"
              style={{ left: marquee.x0, top: marquee.y0, width: marquee.x1 - marquee.x0, height: marquee.y1 - marquee.y0 }}
            />
          )}
        </div>
      </div>
      {menu && <ContextMenu menu={menu} onClose={closeMenu} />}
    </section>
  );
}

function Playhead({ zoom }: { zoom: number }) {
  const playhead = useEditor((s) => s.playhead);
  return <div className="playhead" style={{ transform: `translateX(${HEADER_WIDTH + playhead * zoom}px)` }} />;
}

interface Ghost {
  trackId: string;
  left: number;
  width: number;
  ok: boolean;
  insert: boolean;
}

type TrackNote = PlacedNote & { clipId: string };

/** Pin above a clip: a vertical line at the moment, a bar for spans, and the title beside it. */
function NoteFlags({ notes, zoom }: { notes: TrackNote[]; zoom: number }) {
  const actions = useNoteActions();
  return (
    <>
      {notes.map((n, i) => {
        const x = n.time * zoom;
        const next = notes[i + 1];
        const room = next ? Math.max(24, next.time * zoom - x - 8) : 260;
        const span = n.note.duration * zoom;
        const edit = () => cmdOpenClipEditor(n.clipId, n.ref.noteId);
        return (
          <div key={n.clipId + ":" + n.ref.noteId} className={"note-flag label-" + n.note.color} style={{ left: x }}>
            <div className="note-line" />
            {span > 2 && <div className="note-span" style={{ width: span }} />}
            <button
              className="note-label"
              style={{ maxWidth: Math.max(room, span) }}
              title={[n.note.title, n.note.text].filter(Boolean).join("\n")}
              onPointerDown={(e) => e.stopPropagation()}
              {...actions.on(n.ref, edit)}
              // A click picks the note (Delete then removes it) and goes there; a double-click opens it.
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.focus({ preventScroll: true });
                useEditor.getState().setPlayhead(n.time);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                edit();
              }}
            >
              {n.note.title || "•"}
            </button>
          </div>
        );
      })}
      {actions.menu}
    </>
  );
}

interface TrackRowProps {
  track: Track;
  row: number;
  active: boolean;
  divider: boolean;
  clips: Clip[];
  mediaById: Map<string, MediaItem>;
  zoom: number;
  selected: Set<string>;
  ghost: Ghost | null;
  /** Note flags to draw above the clips, or null when notes are hidden. */
  notes: TrackNote[] | null;
  onClipDoubleClick: (clip: Clip) => void;
  onClipPointerDown: (e: React.PointerEvent, clip: Clip) => void;
  onClipHover: (e: React.PointerEvent, clip: Clip) => void;
  onClipContextMenu: (e: React.MouseEvent, clip: Clip) => void;
  onLanePointerDown: (e: React.PointerEvent) => void;
  onLaneContextMenu: (e: React.MouseEvent) => void;
  onToggle: (key: "muted" | "locked" | "hidden" | "solo" | "sync") => void;
  onResizeStart: (e: React.PointerEvent) => void;
  onRemove: () => void;
  canRemove: boolean;
}

function TrackRow(props: TrackRowProps) {
  const { track, row, active, divider, clips, mediaById, zoom, selected, ghost, notes } = props;
  const own = clips.filter((c) => c.trackId === track.id);
  return (
    <>
      <TrackHeader track={track} row={row} active={active} divider={divider} onToggle={props.onToggle} onResizeStart={props.onResizeStart} onRemove={props.onRemove} canRemove={props.canRemove} />
      <div
        className={`tl-lane ${track.kind} ${notes ? "with-notes" : ""} ${divider ? "divider" : ""} ${track.locked ? "locked" : ""} ${track.hidden || track.muted ? "dimmed" : ""}`}
        style={{ gridRow: row }}
        data-lane-track={track.id}
        onPointerDownCapture={() => useEditor.getState().setActiveTrack(track.id)}
        onPointerDown={props.onLanePointerDown}
        onContextMenu={props.onLaneContextMenu}
      >
        {own.map((c) => (
          <ClipView
            key={c.id}
            clip={c}
            media={mediaById.get(c.mediaId)}
            kind={track.kind}
            zoom={zoom}
            selected={selected.has(c.id)}
            onPointerDown={props.onClipPointerDown}
            onPointerMove={props.onClipHover}
            onContextMenu={props.onClipContextMenu}
            onDoubleClick={props.onClipDoubleClick}
          />
        ))}
        {own.map((a) => {
          if (!a.transitionOut) return null;
          const end = a.start + a.out - a.in;
          const b = own.find((o) => o.id !== a.id && Math.abs(o.start - end) < 1e-6);
          if (!b) return null;
          const w = transitionWindow(a, b, a.transitionOut);
          return (
            <div
              key={`tr-${a.id}`}
              className={`transition-block ${selected.has(a.id) ? "selected" : ""}`}
              style={{ left: w.from * zoom, width: Math.max(6, w.duration * zoom) }}
              title={a.transitionOut.kind}
              onPointerDown={(e) => {
                e.stopPropagation();
                useEditor.getState().setSelection([a.id]);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                cmdRemoveTransition(a.id);
              }}
            >
              <span>⟷</span>
            </div>
          );
        })}
        {notes && <NoteFlags notes={notes} zoom={zoom} />}
        {track.kind === "audio" && <RecordingBlock trackId={track.id} zoom={zoom} />}
        {ghost && (
          <div
            className={`drop-ghost ${ghost.ok ? "" : "invalid"} ${ghost.insert ? "insert" : ""}`}
            style={{ left: ghost.left, width: ghost.width }}
          />
        )}
      </div>
    </>
  );
}
