// The viewer undocked into a window of its own, for a second screen. The window is
// opened by this page, so it shares its
// scripts: React renders the viewer into it and the player draws on its canvas.
import { useEditor } from "../store/editor";

let win: Window | null = null;
let styleSync: MutationObserver | null = null;

/** The element the undocked viewer renders into, while its window is open. */
export function popoutRoot(): HTMLElement | null {
  return win && !win.closed ? win.document.getElementById("popout-root") : null;
}

const isField = (el: EventTarget | null) =>
  el instanceof Element && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el as HTMLElement).isContentEditable);

/** Copies the page's stylesheets and theme into the window, and keeps new ones coming. */
function mirrorStyles(doc: Document) {
  const copy = (n: Node) => {
    if (n instanceof HTMLStyleElement || (n instanceof HTMLLinkElement && n.rel === "stylesheet")) doc.head.append(n.cloneNode(true));
  };
  document.head.querySelectorAll("style, link[rel=stylesheet]").forEach(copy);
  for (const a of Array.from(document.documentElement.attributes)) doc.documentElement.setAttribute(a.name, a.value);
  styleSync?.disconnect();
  styleSync = new MutationObserver((records) => {
    for (const r of records) r.addedNodes.forEach(copy);
    if (records.some((r) => r.type === "attributes")) {
      for (const a of Array.from(document.documentElement.attributes)) doc.documentElement.setAttribute(a.name, a.value);
    }
  });
  styleSync.observe(document.head, { childList: true });
  styleSync.observe(document.documentElement, { attributes: true });
}

/** Undocks the viewer into its own window (or brings that window forward). */
export function undockViewer(title: string) {
  if (win && !win.closed) {
    win.focus();
    return;
  }
  // "about:blank", not "": WebKitGTK reports an empty URL, which Tauri cannot parse and refuses.
  const w = window.open("about:blank", "videoedit-viewer", "popup,width=1100,height=680");
  if (!w) return;
  win = w;
  const doc = w.document;
  doc.title = title;
  mirrorStyles(doc);
  doc.body.className = "popout-body";
  doc.body.innerHTML = '<div id="popout-root"></div>';
  // Keys pressed over the viewer window drive the editor as usual (Space, J/K/L, arrows…).
  for (const type of ["keydown", "keyup"] as const) {
    w.addEventListener(type, (e) => {
      if (isField(e.target)) return;
      const copy = new KeyboardEvent(type, e);
      window.dispatchEvent(copy);
      if (copy.defaultPrevented) e.preventDefault();
    });
  }
  // Closing the window docks the viewer again.
  w.addEventListener("pagehide", () => {
    if (win === w) {
      win = null;
      styleSync?.disconnect();
      useEditor.getState().setViewerPopout(false);
    }
  });
  // Reloading or leaving the main page takes the window along.
  window.addEventListener("pagehide", () => w.close(), { once: true });
  useEditor.getState().setViewerPopout(true);
}

/** Puts the viewer back into the main window. */
export function dockViewer() {
  const w = win;
  win = null;
  styleSync?.disconnect();
  useEditor.getState().setViewerPopout(false);
  w?.close();
}
