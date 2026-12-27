import { useEffect } from "react";
import { ClipEditor } from "./components/ClipEditor";
import { HelpDialog } from "./components/HelpDialog";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { DragGhost, Toasts } from "./components/Overlays";
import { PageTabs } from "./components/PageTabs";
import { SettingsDialog } from "./components/SettingsDialog";
import { SilenceDialog } from "./components/SilenceDialog";
import { TopBar } from "./components/TopBar";
import { runSelftest } from "./dev/selftest";
import { backend } from "./lib/backend";
import { offerRecovery, startAutosave } from "./lib/autosave";
import { openStartupFile } from "./lib/commands";
import { useAppEvents } from "./lib/useAppEvents";
import { ColorPage } from "./pages/ColorPage";
import { DeliverPage } from "./pages/DeliverPage";
import { AudioPage } from "./pages/AudioPage";
import { EditPage } from "./pages/EditPage";
import { MediaPage } from "./pages/MediaPage";
import { useEditor } from "./store/editor";

let started = false;

/** One-time startup (StrictMode runs effects twice in development). */
async function startup() {
  if (started) return;
  started = true;
  const selftest = await runSelftest();
  if (!selftest) {
    useEditor.subscribe((s, before) => {
      if (s.projectPath !== before.projectPath) void backend.sessionProject(s.projectPath).catch(() => {});
    });
    await offerRecovery();
    await openStartupFile();
    try {
      if (!localStorage.getItem("videoedit.welcomed")) {
        localStorage.setItem("videoedit.welcomed", "1");
        useEditor.getState().setHelp("start");
      }
    } catch {
      // No storage: skip the welcome.
    }
  }
  startAutosave();
}

export function App() {
  const page = useEditor((s) => s.page);
  useAppEvents();

  useEffect(() => void startup(), []);

  return (
    <div className="app">
      <TopBar />
      <main className="page">
        <ErrorBoundary>
          {page === "media" && <MediaPage />}
          {page === "edit" && <EditPage />}
          {page === "color" && <ColorPage />}
          {page === "audio" && <AudioPage />}
          {page === "deliver" && <DeliverPage />}
        </ErrorBoundary>
      </main>
      <PageTabs />
      <SettingsDialog />
      <SilenceDialog />
      <ClipEditor />
      <HelpDialog />
      <Toasts />
      <DragGhost />
    </div>
  );
}
