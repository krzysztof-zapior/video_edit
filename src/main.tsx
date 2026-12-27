import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./i18n";
import "edit-shared/base.css";
import "./styles.css";
import { App } from "./App";

// The native context menu (Reload, Inspect…) makes no sense in an editor.
if (!import.meta.env.DEV) window.addEventListener("contextmenu", (e) => e.preventDefault());

// Development aid: the shape cards of the library as a picture (VITE_LIBRARY_SHOT=<path> → <path>.b64, <path>.report.txt).
const shotPath = import.meta.env.DEV ? (import.meta.env.VITE_LIBRARY_SHOT as string | undefined) : undefined;
if (shotPath)
  void Promise.all([import("edit-shared/dev/libraryShot"), import("./lib/backend")]).then(async ([m, b]) => {
    const r = await m.libraryShot(".media-pool .panel-tabs button", 2);
    await b.backend.writeText(`${shotPath}.b64`, r.png);
    await b.backend.writeText(`${shotPath}.report.txt`, `${r.cards} cards: ${r.names.join(", ")}\n`);
  });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
