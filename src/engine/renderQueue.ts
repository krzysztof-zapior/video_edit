// Render queue: jobs run one after another, each with its own output settings.
import { create } from "zustand";
import { uid } from "edit-shared/id";
import { useEditor } from "../store/editor";
import { CancelledError, exportProject, type ExportHandle, type ExportProgress, type ExportSettings } from "./exporter";
import { player } from "./player";

export type JobStatus = "queued" | "rendering" | "done" | "error" | "cancelled";

export interface RenderJob {
  id: string;
  /** Short description, e.g. the preset name. */
  label: string;
  settings: ExportSettings;
  status: JobStatus;
  progress: ExportProgress | null;
  error?: string;
  seconds?: number;
}

interface QueueState {
  jobs: RenderJob[];
  running: boolean;
  add: (label: string, settings: ExportSettings) => void;
  remove: (id: string) => void;
  clearFinished: () => void;
  update: (id: string, patch: Partial<RenderJob>) => void;
  setRunning: (on: boolean) => void;
}

export const useRenderQueue = create<QueueState>()((set, get) => ({
  jobs: [],
  running: false,
  add: (label, settings) => {
    // Two jobs writing the same file would overwrite each other: number the later one.
    const taken = new Set(get().jobs.filter((j) => j.status === "queued").map((j) => j.settings.output.toLowerCase()));
    let output = settings.output;
    for (let n = 2; taken.has(output.toLowerCase()); n++) output = settings.output.replace(/(\.mp4)?$/i, `_${n}.mp4`);
    set({ jobs: [...get().jobs, { id: uid(), label, settings: { ...settings, output }, status: "queued", progress: null }] });
  },
  remove: (id) => set({ jobs: get().jobs.filter((j) => j.id !== id || j.status === "rendering") }),
  clearFinished: () => set({ jobs: get().jobs.filter((j) => j.status === "queued" || j.status === "rendering") }),
  update: (id, patch) => set({ jobs: get().jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) }),
  setRunning: (running) => set({ running }),
}));

let current: ExportHandle | null = null;

/**
 * Renders every queued job in order, each from the timeline as it is when that
 * job starts. Stops early if `stopQueue` is called.
 */
export async function runQueue() {
  const q = useRenderQueue.getState();
  if (q.running) return;
  q.setRunning(true);
  player.pause();
  try {
    for (;;) {
      const job = useRenderQueue.getState().jobs.find((j) => j.status === "queued");
      if (!job || !useRenderQueue.getState().running) break;
      const handle: ExportHandle = { cancelled: false };
      current = handle;
      q.update(job.id, { status: "rendering", progress: null, error: undefined });
      const started = performance.now();
      try {
        await exportProject(useEditor.getState().project, job.settings, handle, (progress) => q.update(job.id, { progress }));
        q.update(job.id, { status: "done", seconds: (performance.now() - started) / 1000 });
      } catch (e) {
        q.update(job.id, e instanceof CancelledError ? { status: "cancelled" } : { status: "error", error: String(e) });
      }
    }
  } finally {
    current = null;
    useRenderQueue.getState().setRunning(false);
  }
}

/** Cancels the job being rendered and leaves the rest queued. */
export function stopQueue() {
  useRenderQueue.getState().setRunning(false);
  if (current) current.cancelled = true;
}
