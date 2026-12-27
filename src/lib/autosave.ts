// Periodic crash-recovery snapshots. The user's .vproj is only written by an
// explicit save; the snapshot is deleted whenever the project is saved, opened,
// replaced or deliberately closed.
import { ask } from "@tauri-apps/plugin-dialog";
import i18n from "../i18n";
import { revalidateMedia } from "../media/importer";
import type { Project } from "edit-shared/model/project";
import { useEditor } from "../store/editor";
import { backend } from "./backend";

interface Snapshot {
  savedAt: number;
  projectPath: string | null;
  project: Project;
}

export const AUTOSAVE_OPTIONS = [0, 30, 60, 120, 300] as const;
const STORAGE_KEY = "videoedit.autosaveSeconds";
const DEFAULT_SECONDS = 60;

export function autosaveSeconds(): number {
  try {
    const v = Number(localStorage.getItem(STORAGE_KEY));
    return localStorage.getItem(STORAGE_KEY) !== null && Number.isFinite(v) ? v : DEFAULT_SECONDS;
  } catch {
    return DEFAULT_SECONDS;
  }
}

let timer: ReturnType<typeof setInterval> | null = null;
let lastWritten = "";

export function setAutosaveSeconds(seconds: number) {
  try {
    localStorage.setItem(STORAGE_KEY, String(seconds));
  } catch {
    // Falls back to the default next session.
  }
  startAutosave();
}

async function writeSnapshot() {
  const { project, projectPath, dirty } = useEditor.getState();
  if (!dirty) return;
  const body = JSON.stringify(project);
  if (body === lastWritten) return;
  const snapshot: Snapshot = { savedAt: Date.now(), projectPath, project };
  try {
    await backend.autosaveWrite(JSON.stringify(snapshot));
    lastWritten = body;
    useEditor.getState().setLastAutosave(snapshot.savedAt);
  } catch (e) {
    console.warn("autosave failed", e);
  }
}

/** (Re)starts the autosave timer with the current interval setting. */
export function startAutosave() {
  if (timer) clearInterval(timer);
  timer = null;
  const seconds = autosaveSeconds();
  if (seconds > 0) timer = setInterval(() => void writeSnapshot(), seconds * 1000);
}

export async function clearAutosave() {
  lastWritten = "";
  useEditor.getState().setLastAutosave(null);
  await backend.autosaveClear().catch(() => {});
}

/** On startup: offers the work left behind by crashes, one after another until one is restored. */
export async function offerRecovery() {
  for (let raw = await backend.autosaveRead().catch(() => null); raw; raw = await backend.autosaveRead().catch(() => null)) {
    let snap: Snapshot | null = null;
    try {
      snap = JSON.parse(raw) as Snapshot;
    } catch {
      // Damaged: put aside like a declined one.
    }
    if (snap?.project?.version === 1) {
      const when = new Date(snap.savedAt).toLocaleString(i18n.language);
      const restore = await ask(i18n.t("dialog.recover", { name: snap.project.name, when }), { title: "VideoEdit", kind: "warning" });
      if (restore) return restoreSnapshot(snap);
    }
    // Into the history; the next read finds the next one. If that fails, stop rather than ask forever.
    lastWritten = "";
    try {
      await backend.autosaveClear();
    } catch (e) {
      return console.warn("could not retire the recovery copy", e);
    }
  }
}

async function restoreSnapshot(snap: Snapshot) {
  const st = useEditor.getState();
  st.loadProject(snap.project, snap.projectPath);
  // Restored work is not on disk yet.
  st.patchProject(() => {});
  snap.project.media.forEach((m) => void revalidateMedia(m));
  const n = await backend.autosaveWaiting().catch(() => 0);
  if (n > 0) st.toast("info", i18n.t("dialog.recoverMore", { n }));
}
