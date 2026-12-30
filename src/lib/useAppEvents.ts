import { getCurrentWebview } from "@tauri-apps/api/webview";
import { showRecentMenu } from "../components/RecentMenu";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask } from "@tauri-apps/plugin-dialog";
import { useEffect } from "react";
import i18n from "../i18n";
import { backend } from "./backend";
import { nextEditPoint, player } from "../engine/player";
import { recording, toggleRecording } from "../engine/recorder";
import { importFiles, whenSettled } from "../media/importer";
import { projectDuration } from "edit-shared/model/ops";
import { useEditor } from "../store/editor";
import { clearAutosave } from "./autosave";
import {
  cmdAddNote,
  cmdAddTransition,
  cmdDuplicate,
  cmdOpenClipEditor,
  cmdClearMarks,
  cmdCopy,
  cmdCut,
  cmdDeleteSelection,
  cmdEditAtPlayhead,
  cmdPlaceOnTop,
  cmdReplaceAtPlayhead,
  cmdAppendSelected,
  cmdGoToMark,
  cmdImportMedia,
  cmdMarkClip,
  cmdMarkIn,
  cmdMarkOut,
  cmdNewProject,
  cmdNudge,
  cmdOpenProject,
  cmdPaste,
  cmdPasteImage,
  cmdPasteText,
  cmdSaveProject,
  cmdSelectAll,
  cmdSplitAtPlayhead,
  cmdToggleDisabled,
  cmdToggleLink,
  cmdSaveStill,
  cmdToggleCinema,
  cmdSelectFrom,
  cmdFreezeFrame,
  placeMedia,
  revealMedia,
} from "./commands";
import { folderAt, laneAt } from "./mediaDrag";
import { dockViewer } from "./popout";

/** Inputs that only take clicks: shortcuts still work while one has focus. */
const CLICK_INPUTS = new Set(["checkbox", "radio", "range", "button", "submit", "reset", "color", "file"]);

/** Whether keys go into a field (text, a number, a list) rather than to the editor. */
const isField = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLElement &&
  ((el.tagName === "INPUT" && !CLICK_INPUTS.has((el as HTMLInputElement).type)) || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

const isTyping = (e: KeyboardEvent) => isField(e.target);

/**
 * A press on the timeline or a viewer takes the focus out of the field, so shortcuts work again,
 * also where the press itself is consumed (the viewer's transform handles, drags).
 */
function onPointerDownCapture(e: PointerEvent) {
  const active = document.activeElement;
  // A file in the library or a note keeps the focus (Delete removes it) until something else is pressed.
  const picked = ".media-card, [data-note]";
  if (active instanceof HTMLElement && active.matches(picked) && !(e.target instanceof Element && e.target.closest(picked))) active.blur();
  if (!isField(active) || !(e.target instanceof Node) || active.contains(e.target)) return;
  // Only over the timeline, the viewers and the library: elsewhere (e.g. the Text+ toolbar)
  // a press may keep the focus on purpose.
  if (e.target instanceof Element && e.target.closest(".panel.timeline, .panel.viewer, .panel.source-viewer, .panel.media-pool") && !isField(e.target)) active.blur();
}

/**
 * A held key repeats about as fast as frames play. When a frame takes longer to show than that,
 * the repeats pile up and go on moving the playhead after the key is released, as if it were
 * playing. So repeats that waited this long (ms) are dropped…
 */
const STALE_REPEAT_MS = 120;
/** …and a held arrow steps at most once per frame actually drawn. */
let stepPending = false;
function stepOnce(frames: number, repeat: boolean) {
  if (repeat && stepPending) return;
  stepPending = true;
  requestAnimationFrame(() => (stepPending = false));
  player.step(frames);
}

/** K held down turns J/L into single-frame steps, as in most NLEs. */
let kHeld = false;

function onKeyUp(e: KeyboardEvent) {
  if (e.key.toLowerCase() === "k") kHeld = false;
  if (e.key === "Alt") useEditor.getState().setNotesPeek(false);
}

function onBlur() {
  kHeld = false;
  useEditor.getState().setNotesPeek(false);
}

function onKeyDown(e: KeyboardEvent) {
  // Holding Alt peeks at notes; Windows would otherwise move focus to the (absent) menu bar.
  if (e.key === "Alt") {
    e.preventDefault();
    if (!e.repeat) useEditor.getState().setNotesPeek(true);
    return;
  }
  if (e.key === "F1") {
    e.preventDefault();
    const st = useEditor.getState();
    st.setHelp(st.help ? null : "start");
    return;
  }
  if (isTyping(e) || useEditor.getState().settingsOpen || useEditor.getState().clipEditor || useEditor.getState().help) return;
  if (e.repeat && e.timeStamp > 0 && performance.now() - e.timeStamp > STALE_REPEAT_MS) return e.preventDefault();
  const st = useEditor.getState();
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  const handled = () => e.preventDefault();

  // While recording (or counting in) these keys only end it.
  if (recording() && !ctrl && !e.altKey && ["r", " ", "k", "escape"].includes(key)) {
    handled();
    if (!e.repeat) void toggleRecording();
    return;
  }

  if (ctrl) {
    if (key === "z" && !e.shiftKey) return handled(), st.undo();
    if ((key === "z" && e.shiftKey) || key === "y") return handled(), st.redo();
    if (key === "s") return handled(), void cmdSaveProject(e.shiftKey);
    if (key === "o" && e.shiftKey) return handled(), showRecentMenu();
    if (key === "o") return handled(), void cmdOpenProject();
    if (key === "n") return handled(), void cmdNewProject();
    if (key === "i") return handled(), void cmdImportMedia();
    if (key === "a") return handled(), cmdSelectAll();
    if (key === "b" || key === "k") return handled(), cmdSplitAtPlayhead();
    // Ctrl+C / X / V go through the browser's copy, cut and paste events (below),
    // which can read images and text from the system clipboard.
    if (key === "c" || key === "x" || key === "v") return;
    if (key === "l" && e.altKey) return handled(), cmdToggleLink();
    if (key === "g" && e.altKey) return handled(), void cmdSaveStill();
    if (key === "t") return handled(), cmdAddTransition();
    if (key === "d") return handled(), cmdDuplicate();
    return;
  }

  if (e.altKey) {
    if (key === "i") return handled(), cmdClearMarks("in");
    if (key === "o") return handled(), cmdClearMarks("out");
    if (key === "x") return handled(), cmdClearMarks("both");
    return;
  }

  const fps = st.project.settings.fps;
  switch (e.code) {
    case "Comma":
      return handled(), cmdNudge(e.shiftKey ? -5 : -1);
    case "Period":
      return handled(), cmdNudge(e.shiftKey ? 5 : 1);
    case "F2": {
      handled();
      const id = st.selection[st.selection.length - 1];
      if (id) cmdOpenClipEditor(id);
      return;
    }
    case "F9":
      return handled(), cmdEditAtPlayhead("insert");
    case "F10":
      return handled(), cmdEditAtPlayhead("overwrite");
    case "F11":
      return handled(), cmdReplaceAtPlayhead();
    case "F12":
      return handled(), e.shiftKey ? cmdAppendSelected() : cmdPlaceOnTop();
  }
  switch (e.key) {
    case " ": {
      handled();
      // Over a pool item, Space auditions it instead of playing the timeline.
      if (st.hoverMediaId && st.page !== "deliver") {
        player.pause();
        st.setPreviewMediaId(st.previewMediaId === st.hoverMediaId ? null : st.hoverMediaId);
        return;
      }
      if (st.previewMediaId) st.setPreviewMediaId(null);
      return player.toggle();
    }
    case "ArrowLeft":
      return handled(), stepOnce(e.shiftKey ? -Math.round(fps) : -1, e.repeat);
    case "ArrowRight":
      return handled(), stepOnce(e.shiftKey ? Math.round(fps) : 1, e.repeat);
    case "ArrowUp":
    case "ArrowDown": {
      handled();
      const target = nextEditPoint(st.project, st.playhead, e.key === "ArrowDown" ? 1 : -1);
      if (target !== null) {
        player.pause();
        st.setPlayhead(target);
      }
      return;
    }
    case "Home":
      return handled(), player.pause(), st.setPlayhead(0);
    case "End":
      return handled(), player.pause(), st.setPlayhead(projectDuration(st.project));
    case "Delete":
    case "Backspace":
      return handled(), cmdDeleteSelection(e.shiftKey);
    case "Escape":
      if (st.cinema) return handled(), void cmdToggleCinema(false);
      // Nothing selected: Esc clears the In–Out range instead.
      if (!st.selection.length && (st.project.markIn !== undefined || st.project.markOut !== undefined)) return handled(), cmdClearMarks("both");
      return st.setSelection([]);
    case "+":
    case "=":
      return st.setZoom(st.zoom * 1.5);
    case "-":
      return st.setZoom(st.zoom / 1.5);
  }

  switch (key) {
    case "j":
    case "l": {
      handled();
      const dir = key === "l" ? 1 : -1;
      if (kHeld) player.step(dir);
      else if (!e.repeat) player.shuttle(dir);
      return;
    }
    case "k":
      kHeld = true;
      return handled(), player.pause();
    case "i":
      return handled(), e.shiftKey ? cmdGoToMark("in") : cmdMarkIn();
    case "o":
      return handled(), e.shiftKey ? cmdGoToMark("out") : cmdMarkOut();
    case "x":
      return handled(), cmdMarkClip();
    case "m":
      return handled(), cmdAddNote();
    case "d":
      return handled(), cmdToggleDisabled();
    case "a":
      return st.setTool("select");
    case "t":
      return st.setTool("trim");
    case "b":
      return st.setTool("blade");
    case "n":
      return st.setSnapping(!st.snapping);
    case "z":
      if (e.shiftKey) window.dispatchEvent(new Event("videoedit:fit-timeline"));
      return;
    case "p":
      return handled(), void cmdToggleCinema();
    case "y":
      return handled(), cmdSelectFrom(e.shiftKey ? -1 : 1);
    case "r":
      // Shift+R: freeze frame.
      if (e.shiftKey) return handled(), cmdFreezeFrame();
      // R: record a voiceover, on the pages with the timeline.
      if (!e.repeat && (st.page === "edit" || st.page === "audio")) return handled(), void toggleRecording();
      return;
  }
}

/** Marks clips copied in the timeline, so a later paste knows the system clipboard still holds them. */
const CLIPS_MARK = "application/x-videoedit-clips";

/** Copy, cut and paste apply to the timeline unless a text field or a dialog has them. */
const timelineClipboard = (e: ClipboardEvent) => {
  const el = e.target as HTMLElement | null;
  const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
  const st = useEditor.getState();
  return !typing && !st.settingsOpen && !st.clipEditor && !st.help;
};

function onCopy(e: ClipboardEvent) {
  if (!timelineClipboard(e) || !cmdCopy()) return;
  e.preventDefault();
  e.clipboardData?.setData(CLIPS_MARK, "1");
  if (e.type === "cut") cmdCut();
}

/**
 * Ctrl+V: clips copied in the timeline paste as before; otherwise an image or text
 * from the system clipboard goes onto the active track at the playhead.
 */
function onPaste(e: ClipboardEvent) {
  if (!timelineClipboard(e)) return;
  e.preventDefault();
  const data = e.clipboardData;
  if (!data || data.types.includes(CLIPS_MARK)) return cmdPaste();
  const files = [...data.items].filter((i) => i.kind === "file");
  const image = files.find((i) => i.type.startsWith("image/"))?.getAsFile();
  if (image) return void cmdPasteImage(image);
  const text = data.getData("text/plain");
  if (text.trim()) return cmdPasteText(text);
  void (async () => {
    // WebKitGTK (Linux) leaves images out of the event: ask the system clipboard directly.
    const png = await backend.clipboardImage().catch(() => new Uint8Array());
    if (png.length) return cmdPasteImage(new Blob([png], { type: "image/png" }));
    if (files.length) return useEditor.getState().toast("info", i18n.t("paste.onlyImagesText"));
    cmdPaste();
  })();
}

/** Global keyboard shortcuts, files dropped from Explorer and the unsaved-changes guard. */
export function useAppEvents() {
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("pointerdown", onPointerDownCapture, true);
    window.addEventListener("blur", onBlur);
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("paste", onPaste);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("pointerdown", onPointerDownCapture, true);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    const unlisteners: (() => void)[] = [];

    getCurrentWebview()
      .onDragDropEvent(async (event) => {
        if (event.payload.type !== "drop") return;
        const ratio = window.devicePixelRatio || 1;
        const { x, y } = event.payload.position;
        const hit = laneAt(x / ratio, y / ratio);
        const folder = folderAt(x / ratio, y / ratio);
        const ids = await importFiles(event.payload.paths, folder === null ? undefined : folder || null);
        if (!hit) {
          if (folder === null) revealMedia(ids[0]);
          return;
        }
        // Files dropped on a lane are placed one after another from the drop point.
        let time = hit.time;
        for (const id of ids) {
          const m = await whenSettled(id);
          if (!m || m.status === "error") continue;
          if (placeMedia(id, hit.trackId, time)) time += m.kind === "image" ? 5 : m.duration;
        }
      })
      .then((un) => (disposed ? un() : unlisteners.push(un)));

    const win = getCurrentWindow();
    win
      .onCloseRequested(async (event) => {
        if (useEditor.getState().dirty) {
          const leave = await ask(i18n.t("dialog.unsavedOnClose"), { title: "VideoEdit", kind: "warning" });
          if (!leave) return event.preventDefault();
        }
        // Closing on purpose: the recovery snapshot is no longer wanted.
        await clearAutosave();
        // The undocked viewer would otherwise keep the app running.
        dockViewer();
      })
      .then((un) => (disposed ? un() : unlisteners.push(un)));

    return () => {
      disposed = true;
      unlisteners.forEach((un) => un());
    };
  }, []);
}
