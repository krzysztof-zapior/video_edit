import { POLYLINE_SAMPLE, ShapePreview, sketchSample } from "edit-shared/ShapePreview";
import { useCallback, useMemo, useState } from "react";
import { ContextMenu, type MenuState } from "edit-shared/ContextMenu";
import { useTranslation } from "react-i18next";
import { fileUrl } from "../lib/backend";
import {
  cmdAddShape,
  cmdStartSketch,
  cmdStartArea,
  cmdStartLine,
  cmdAddTitle,
  cmdAddTransition,
  cmdAppendToTimeline,
  cmdImportMedia,
  cmdRemoveFolder,
  cmdRemoveMedia,
  cmdRemoveUnusedMedia,
  SHAPE_PREFIX,
  TITLE_PREFIX,
  TRANSITION_PREFIX,
  EFFECT_PREFIX,
  cmdAddEffect,
} from "../lib/commands";
import { SHAPE_PRESETS, shapePreset } from "../model/shapes";
import { TITLE_TEMPLATES } from "../model/titles";
import { mediaMatches } from "../model/notes";
import { NotesPanel } from "./NotesPanel";
import { TRANSITION_KINDS } from "edit-shared/model/project";
import { EFFECT_KINDS, isMoment } from "edit-shared/model/effects";
import { FOLDER_PREFIX, folderAt, startMediaDrag } from "../lib/mediaDrag";
import { addFolder, filesInside, folderLabel, folderOrTop, folderPath, foldersIn, moveMedia, renameFolder } from "../model/folders";
import { formatDuration } from "edit-shared/model/time";
import type { MediaFolder, MediaItem } from "edit-shared/model/project";
import { useEditor } from "../store/editor";
import { Icon } from "edit-shared/Icon";

const KIND_ICON = { video: "film", audio: "music", image: "image" } as const;

function StatusBadge({ m }: { m: MediaItem }) {
  const { t } = useTranslation();
  if (m.status === "ready") return null;
  return (
    <span className={`media-status ${m.status}`} title={m.error}>
      {m.status === "error" ? <Icon name="alert" size={12} /> : <span className="spinner" />}
      {t(`media.status.${m.status}`)}
    </span>
  );
}

interface CardProps {
  m: MediaItem;
  selected: boolean;
  used: boolean;
  /** Where the file is, shown in search results. */
  place?: string;
  onSelect: (e: React.PointerEvent | React.MouseEvent, m: MediaItem) => void;
  onMenu: (e: React.MouseEvent, m: MediaItem) => void;
  onRemove: (m: MediaItem) => void;
}

function MediaCard({ m, selected, used, place, onSelect, onMenu, onRemove }: CardProps) {
  const { t } = useTranslation();
  const previewing = useEditor((s) => s.previewMediaId === m.id);
  const stopPreview = () => useEditor.getState().setPreviewMediaId(null);
  const src = m.status === "ready" ? fileUrl(m.playbackPath ?? m.path) : undefined;
  return (
    <div
      className={`media-card ${selected ? "selected" : ""} ${m.status} ${m.color ? "label-border-" + m.color : ""}`}
      onPointerEnter={() => useEditor.getState().setHoverMediaId(m.id)}
      onPointerLeave={() => useEditor.getState().hoverMediaId === m.id && useEditor.getState().setHoverMediaId(null)}
      onPointerDown={(e) => {
        // A press on one of several selected files may start dragging them all: a click then selects just it.
        if (!selected || e.ctrlKey || e.metaKey || e.shiftKey) onSelect(e, m);
        e.currentTarget.focus({ preventScroll: true });
        startMediaDrag(e, m.id);
      }}
      onClick={(e) => selected && !e.ctrlKey && !e.metaKey && !e.shiftKey && onSelect(e, m)}
      tabIndex={0}
      onKeyDown={(e) => {
        // The file clicked last goes, not the clips selected on the timeline.
        if (e.key !== "Delete" && e.key !== "Backspace") return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) onRemove(m);
      }}
      onContextMenu={(e) => onMenu(e, m)}
      onDoubleClick={() => cmdAppendToTimeline(m.id)}
      title={[m.name, m.description, t("media.previewHint")].filter(Boolean).join("\n")}
    >
      <div className={`media-thumb kind-${m.kind}`}>
        {previewing && src && m.kind === "video" ? (
          <video src={src} autoPlay onEnded={stopPreview} />
        ) : m.thumbnail ? (
          <img src={fileUrl(m.thumbnail)} alt="" draggable={false} />
        ) : m.waveform ? (
          <img className="wave-thumb" src={fileUrl(m.waveform)} alt="" draggable={false} />
        ) : (
          <Icon name={KIND_ICON[m.kind]} size={28} />
        )}
        {previewing && src && m.kind === "audio" && <audio src={src} autoPlay onEnded={stopPreview} />}
        {previewing && <span className="preview-badge">▶</span>}
        {m.kind !== "image" && m.duration > 0 && <span className="media-duration">{formatDuration(m.duration)}</span>}
        {used && <span className="media-used" />}
        <StatusBadge m={m} />
      </div>
      <div className="media-name">
        <Icon name={KIND_ICON[m.kind]} size={12} />
        <span>{m.name}</span>
        {m.notes?.length ? <span className="media-note-count" title={t("notes.title")}>{m.notes.length}</span> : null}
      </div>
      {place && <div className="media-desc">{place}</div>}
      {m.description && <div className="media-desc">{m.description}</div>}
      {m.tags?.length ? (
        <div className="media-tags">
          {m.tags.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

interface FolderProps {
  f: MediaFolder;
  count: number;
  target: boolean;
  editing: boolean;
  onOpen: () => void;
  onRename: () => void;
  onNamed: (name: string | null) => void;
  onRemove: () => void;
  onMenu: (e: React.MouseEvent) => void;
}

/** A folder among the files: double-click or Enter opens it, files are dropped onto it, F2 renames, Delete removes. */
function FolderCard({ f, count, target, editing, onOpen, onRename, onNamed, onRemove, onMenu }: FolderProps) {
  const { t } = useTranslation();
  return (
    <div
      className={`media-card folder ${target ? "drop-target" : ""}`}
      data-folder-drop={f.id}
      tabIndex={0}
      title={t("folders.cardHint")}
      onPointerDown={(e) => {
        if (editing) return;
        e.currentTarget.focus({ preventScroll: true });
        startMediaDrag(e, FOLDER_PREFIX + f.id);
      }}
      onDoubleClick={() => !editing && onOpen()}
      onContextMenu={onMenu}
      onKeyDown={(e) => {
        if (editing) return;
        const action = { Enter: onOpen, F2: onRename, Delete: onRemove, Backspace: onRemove }[e.key];
        if (!action) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) action();
      }}
    >
      <div className="media-thumb">
        <Icon name="folder" size={32} />
      </div>
      <div className="media-name">
        {editing ? (
          <input
            autoFocus
            defaultValue={f.name}
            spellCheck={false}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => onNamed(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                // Leaving the field may still report a blur: with the old name it changes nothing.
                e.currentTarget.value = f.name;
                onNamed(null);
              }
            }}
          />
        ) : (
          <>
            <span>{f.name}</span>
            <span className="media-note-count">{count}</span>
          </>
        )}
      </div>
    </div>
  );
}

type Tab = "media" | "titles" | "shapes" | "transitions" | "effects" | "notes";
const TAB_KEY = "videoedit.poolTab";

function TitleLibrary() {
  const { t } = useTranslation();
  return (
    <div className="library-list">
      {TITLE_TEMPLATES.map((name) => (
        <div
          key={name}
          className="library-item"
          onPointerDown={(e) => startMediaDrag(e, TITLE_PREFIX + name)}
          onDoubleClick={() => cmdAddTitle(name)}
          title={t("library.dragOrDoubleClick")}
        >
          <span className={`title-sample ${name}`}>{t(`titles.sample.${name}`)}</span>
          <span className="library-name">{t(`titles.${name}`)}</span>
        </div>
      ))}
    </div>
  );
}

const SKETCH_SAMPLE = sketchSample();
/** Two lines of text gone over by hand. */
const MARKER_SAMPLE = [
  [-0.5, -0.42, 0, 0, 0, -0.5, 0.2, 0, 0.5, -0.45, 0.4, 0],
  [-0.5, 0.5, 0.5, 0, -0.1, 0.44, 0.7, 0, 0.25, 0.5, 0.9, 0],
];

function ShapeLibrary() {
  const { t } = useTranslation();
  return (
    <div className="library-list">
      <div className="library-item" onClick={() => cmdStartSketch()} title={t("sketch.startHint")}>
        <ShapePreview id="sketch" style={{ ...shapePreset("arrow", 1080), kind: "sketch", width: 560, height: 240, stroke: 14, head: undefined, strokes: SKETCH_SAMPLE, brush: "pen", smoothing: 0.5 }} />
        <span className="library-name">{t("shapes.kind.sketch")}</span>
      </div>
      <div className="library-item" onClick={() => cmdStartSketch("marker")} title={t("sketch.markerCardHint")}>
        <ShapePreview id="marker" style={{ ...shapePreset("highlighter", 1080), kind: "sketch", width: 560, height: 110, stroke: 90, strokes: MARKER_SAMPLE, brush: "marker", smoothing: 0.5 }} />
        <span className="library-name">{t("sketch.markerCard")}</span>
      </div>
      <div className="library-item" onClick={() => cmdStartSketch("focus")} title={t("sketch.focusCardHint")}>
        <span className="shape-sample focus" />
        <span className="library-name">{t("shapes.kind.focus")}</span>
      </div>
      {(["arrow", "line"] as const).map((kind) => (
        <div key={kind} className="library-item" onClick={() => cmdStartLine(kind)} title={t("lineDraw.cardHint")}>
          <ShapePreview id={`p2p-${kind}`} style={{ ...shapePreset("arrow", 1080), kind, color: kind === "arrow" ? "#ff3b30" : "#ffffff" }} rotation={-22} />
          <span className="library-name">{t(`lineDraw.${kind}`)}</span>
        </div>
      ))}
      <div className="library-item" onClick={() => cmdStartArea(true)} title={t("lineDraw.cardHint")}>
        <ShapePreview id="polyline" style={{ ...shapePreset("arrow", 1080), kind: "area", open: true, fill: null, color: "#ffd400", width: 520, height: 260, points: POLYLINE_SAMPLE, endCap: "arrow" }} />
        <span className="library-name">{t("polyline.button")}</span>
      </div>
      {SHAPE_PRESETS.map((name) => (
        <div
          key={name}
          className="library-item"
          // A closed area is drawn by hand over the viewer.
          onPointerDown={name === "area" ? undefined : (e) => startMediaDrag(e, SHAPE_PREFIX + name)}
          onClick={name === "area" ? () => cmdStartArea() : undefined}
          onDoubleClick={name === "area" ? undefined : () => cmdAddShape(name)}
          title={t(name === "area" ? "area.cardHint" : "library.dragOrDoubleClick")}
        >
          {name === "arrow" || name === "arrowCurved" ? <ShapePreview id={name} style={shapePreset(name, 1080)} /> : <span className={`shape-sample ${name}`} />}
          <span className="library-name">{t(`shapes.preset.${name}`)}</span>
        </div>
      ))}
    </div>
  );
}

function EffectLibrary() {
  const { t } = useTranslation();
  return (
    <div className="library-list">
      {EFFECT_KINDS.map((kind) => (
        <div
          key={kind}
          className="library-item"
          onPointerDown={(e) => startMediaDrag(e, EFFECT_PREFIX + kind)}
          onDoubleClick={() => cmdAddEffect(kind)}
          title={t(isMoment(kind) ? "effects.momentHint" : "effects.lookHint")}
        >
          <span className={`effect-sample ${kind}`} />
          <span className="library-name">{t(`effects.kind.${kind}`)}</span>
        </div>
      ))}
    </div>
  );
}

function TransitionLibrary() {
  const { t } = useTranslation();
  return (
    <div className="library-list">
      {TRANSITION_KINDS.map((kind) => (
        <div
          key={kind}
          className="library-item"
          onPointerDown={(e) => startMediaDrag(e, TRANSITION_PREFIX + kind)}
          onDoubleClick={() => cmdAddTransition(kind)}
          title={t("library.transitionHint")}
        >
          <span className={`transition-sample ${kind}`} />
          <span className="library-name">{t(`transitions.${kind}`)}</span>
        </div>
      ))}
    </div>
  );
}

export function MediaPool({ large = false }: { large?: boolean }) {
  const { t } = useTranslation();
  const [tab, setTabState] = useState<Tab>(() => {
    try {
      return (localStorage.getItem(TAB_KEY) as Tab | null) ?? "media";
    } catch {
      return "media";
    }
  });
  const setTab = (next: Tab) => {
    setTabState(next);
    try {
      localStorage.setItem(TAB_KEY, next);
    } catch {
      // Only remembered for this session.
    }
  };
  const media = useEditor((s) => s.project.media);
  const clips = useEditor((s) => s.project.clips);
  const selectedId = useEditor((s) => s.selectedMediaId);
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState<MenuState | null>(null);
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.mediaSelection);
  const folder = useEditor((s) => folderOrTop(s.project, s.folderId));
  const dropTarget = useEditor((s) => (s.mediaDrag ? folderAt(s.mediaDrag.x, s.mediaDrag.y) : null));
  const [naming, setNaming] = useState<string | null>(null);
  const { openFolder, patchProject } = useEditor.getState();
  const closeMenu = useCallback(() => setMenu(null), []);

  const used = useMemo(() => new Set(clips.map((c) => c.mediaId)), [clips]);
  const searching = query.trim() !== "";
  // A search looks through every folder.
  const shown = media.filter((m) => (searching ? mediaMatches(m, query) : folderOrTop(project, m.folderId) === folder));
  const folders = searching ? [] : foldersIn(project, folder);
  // Only what is on screen counts as selected, or Delete would take files that cannot be seen.
  const picked = shown.filter((m) => selection.includes(m.id)).map((m) => m.id);
  /** What an action on a file applies to: the whole selection when the file is part of it. */
  const targets = (m: MediaItem) => (picked.includes(m.id) ? picked : [m.id]);

  const select = (e: React.PointerEvent | React.MouseEvent, m: MediaItem) => {
    const { setMediaSelection, selectMedia } = useEditor.getState();
    const from = shown.findIndex((x) => x.id === selectedId);
    if (e.shiftKey && from >= 0) {
      const to = shown.indexOf(m);
      setMediaSelection(shown.slice(Math.min(from, to), Math.max(from, to) + 1).map((x) => x.id), selectedId);
    } else if (e.ctrlKey || e.metaKey) {
      const next = picked.includes(m.id) ? picked.filter((id) => id !== m.id) : [...picked, m.id];
      setMediaSelection(next, next[next.length - 1] ?? null);
    } else selectMedia(m.id);
  };

  /** Makes a folder in the open one, puts the files into it and lets you name it. */
  const newFolder = (ids: string[] = []) => {
    let id = "";
    patchProject((p) => {
      id = addFolder(p, t("folders.newName"), folder);
      moveMedia(p, ids, id);
    });
    setQuery("");
    setNaming(id);
  };
  const folderMenu = (e: React.MouseEvent, f: MediaFolder) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: t("folders.open"), shortcut: "Enter", action: () => openFolder(f.id) },
        { label: t("folders.rename"), shortcut: "F2", action: () => setNaming(f.id) },
        "separator",
        { label: t("folders.remove"), shortcut: "Del", action: () => void cmdRemoveFolder(f.id) },
      ],
    });
  };
  const emptyMenu = (e: React.MouseEvent) => {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: t("folders.new"), action: () => newFolder() },
        { label: t("menu.import"), shortcut: "Ctrl+I", action: () => void cmdImportMedia() },
      ],
    });
  };
  const crumb = (id: string | null, name: string) => (
    <button key={id ?? ""} data-folder-drop={id ?? ""} className={`${id === folder ? "current" : ""} ${dropTarget === (id ?? "") ? "drop-target" : ""}`} onClick={() => openFolder(id)}>
      {name}
    </button>
  );

  const openMenu = (e: React.MouseEvent, m: MediaItem) => {
    e.preventDefault();
    const ids = targets(m);
    if (!picked.includes(m.id)) useEditor.getState().selectMedia(m.id);
    const here = folderOrTop(project, m.folderId);
    const move = (to: string | null) => patchProject((p) => moveMedia(p, ids, to));
    const places = (project.folders ?? []).filter((f) => f.id !== here).map((f) => ({ id: f.id, label: folderLabel(project, f.id) }));
    places.sort((a, b) => a.label.localeCompare(b.label));
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: t("media.appendToTimeline"), shortcut: "Shift+F12", action: () => cmdAppendToTimeline(m.id), disabled: m.status !== "ready" },
        "separator",
        { label: t("folders.newWith"), action: () => newFolder(ids) },
        ...(here ? [{ label: t("folders.moveTo", { name: t("folders.top") }), action: () => move(null) }] : []),
        // A long list would not fit the window: the rest is reached by dragging.
        ...places.slice(0, 12).map((f) => ({ label: t("folders.moveTo", { name: f.label }), action: () => move(f.id) })),
        "separator",
        { label: t("media.remove"), shortcut: "Del", action: () => void cmdRemoveMedia(ids) },
        { label: t("media.removeUnused"), action: () => void cmdRemoveUnusedMedia(), disabled: media.every((x) => used.has(x.id)) },
      ],
    });
  };

  return (
    <section className={`panel media-pool ${large ? "large" : ""}`}>
      <div className="panel-head tabs-head">
        <div className="panel-tabs" role="tablist">
          {(["media", "titles", "shapes", "transitions", "effects", "notes"] as Tab[]).map((id) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
              {t(`library.${id}`)}
            </button>
          ))}
        </div>
      </div>
      {tab === "titles" && <TitleLibrary />}
      {tab === "shapes" && <ShapeLibrary />}
      {tab === "transitions" && <TransitionLibrary />}
      {tab === "effects" && <EffectLibrary />}
      {tab === "notes" && <NotesPanel />}
      {tab === "media" && (
      <>
      <div className="media-bar">
        <div className="search">
          <Icon name="search" size={14} />
          <input placeholder={t("media.search")} value={query} onChange={(e) => setQuery(e.target.value)} spellCheck={false} />
        </div>
        <button className="icon-btn" title={t("folders.new")} onClick={() => newFolder()}>
          <Icon name="folderAdd" />
        </button>
        <button className="icon-btn" title={`${t("menu.import")} (Ctrl+I)`} onClick={cmdImportMedia}>
          <Icon name="import" />
        </button>
        <button className="icon-btn" title={`${t(picked.length ? "media.remove" : "media.removeSelectFirst")} (Del)`} disabled={!picked.length} onClick={() => void cmdRemoveMedia(picked)}>
          <Icon name="trash" />
        </button>
      </div>
      {!searching && !!project.folders?.length && (
        <nav className="folder-path">
          {crumb(null, t("folders.top"))}
          {folderPath(project, folder).map((f) => [<span key={`${f.id}>`}>›</span>, crumb(f.id, f.name)])}
        </nav>
      )}
      {media.length === 0 && !project.folders?.length ? (
        <>
          <button className="empty-drop" onClick={cmdImportMedia}>
            <Icon name="import" size={28} />
            <strong>{t("media.emptyTitle")}</strong>
            <span>{t("media.emptyHint")}</span>
          </button>
          <button className="btn small help-link" onClick={() => useEditor.getState().setHelp("start")}>
            <Icon name="help" size={12} /> {t("help.firstTime")}
          </button>
        </>
      ) : (
        <div className="media-grid" onContextMenu={emptyMenu}>
          {folders.map((f) => (
            <FolderCard
              key={f.id}
              f={f}
              count={filesInside(project, f.id)}
              target={dropTarget === f.id}
              editing={naming === f.id}
              onOpen={() => openFolder(f.id)}
              onRename={() => setNaming(f.id)}
              onNamed={(name) => {
                setNaming(null);
                if (name !== null && name.trim() !== f.name) patchProject((p) => renameFolder(p, f.id, name));
              }}
              onRemove={() => void cmdRemoveFolder(f.id)}
              onMenu={(e) => folderMenu(e, f)}
            />
          ))}
          {shown.map((m) => (
            <MediaCard
              key={m.id}
              m={m}
              selected={picked.includes(m.id)}
              used={used.has(m.id)}
              place={searching ? folderLabel(project, folderOrTop(project, m.folderId)) : undefined}
              onSelect={select}
              onMenu={openMenu}
              onRemove={(x) => void cmdRemoveMedia(targets(x))}
            />
          ))}
          {!folders.length && !shown.length && <p className="hint">{t(searching ? "notes.noMatches" : "folders.empty")}</p>}
        </div>
      )}
      </>
      )}
      {menu && <ContextMenu menu={menu} onClose={closeMenu} />}
    </section>
  );
}
