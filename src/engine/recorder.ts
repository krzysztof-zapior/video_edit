// Voiceover: records the microphone while the timeline plays and puts the take on an audio track.
import { create } from "zustand";
import i18n from "../i18n";
import { backend, dirname, joinPath } from "../lib/backend";
import { importFiles, whenSettled } from "../media/importer";
import { placeTake, takeOf, voiceTrack } from "../model/voiceover";
import { addTrack } from "edit-shared/model/ops";
import { frameRound } from "edit-shared/model/time";
import { useEditor } from "../store/editor";
import { silenceProject } from "./audioGraph";
import { player } from "./player";

export interface RecordSettings {
  /** Microphone; empty = the system's default. */
  device: string;
  /** RNNoise noise suppression, as in OBS. */
  denoise: boolean;
  /** Seconds counted down before recording. */
  countIn: number;
  /** Play the project's sound while recording (for headphones). */
  playSound: boolean;
  /** Moves takes earlier by this many ms, for sound devices with a delay the system does not report. */
  syncMs: number;
}

const DEFAULTS: RecordSettings = { device: "", denoise: true, countIn: 3, playSound: true, syncMs: 0 };
const KEY = "videoedit.record";
/** Seconds of file per level reading. */
export const LEVEL_STEP = 0.05;
/** Below this peak (about -54 dBFS) a whole take counts as silence. */
const SILENT = 0.002;

function savedSettings(): RecordSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

interface RecorderState {
  /** starting: opening the microphone; saving: the take is being put on the timeline. */
  phase: "idle" | "starting" | "countIn" | "recording" | "saving";
  /** Seconds left to count. */
  count: number;
  trackId: string | null;
  /** Timeline time the take starts at. */
  from: number;
  /** The timeline is shown at least this far, seconds. */
  extent: number;
  settings: RecordSettings;
}

export const useRecorder = create<RecorderState>()(() => ({ phase: "idle", count: 0, trackId: null, from: 0, extent: 0, settings: savedSettings() }));

export function setRecordSettings(patch: Partial<RecordSettings>) {
  const settings = { ...useRecorder.getState().settings, ...patch };
  useRecorder.setState({ settings });
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Applies to this session only.
  }
}

export const recording = () => useRecorder.getState().phase !== "idle";

const now = () => performance.timeOrigin + performance.now();
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

/** The take in progress. */
interface Session {
  peaks: number[];
  /** When the file's first sample was captured, epoch ms. */
  startedAt: number;
  /** Timeline time minus wall-clock time (s), read off playback; the median evens out the steps of the audio clock. */
  offsets: number[];
  /** Timeline time last heard: where the take ends. */
  heard: number;
  cancelled: boolean;
  failed: boolean;
}
let session: Session | null = null;

/** Peaks of the file so far and the file time the take starts at, for drawing it live. */
export function livePeaks(): { peaks: number[]; in: number } {
  const s = session;
  if (!s?.offsets.length) return { peaks: [], in: 0 };
  return { peaks: s.peaks, in: Math.max(0, useRecorder.getState().from - (s.startedAt / 1000 + median(s.offsets.slice(0, 31)))) };
}

function fileName() {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `voiceover-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.wav`;
}

/** R / the record button: starts a take, cancels the count-in, or ends the take. */
export async function toggleRecording(): Promise<void> {
  const { phase } = useRecorder.getState();
  if (phase === "idle") return start();
  if (phase === "recording") return player.pause();
  // Still opening the microphone or counting: start() sees this and cleans up.
  if (session && phase !== "saving") session.cancelled = true;
}

const reset = () => {
  session = null;
  useRecorder.setState({ phase: "idle", count: 0, trackId: null, extent: 0 });
};

async function start() {
  const st = useEditor.getState;
  const { settings } = useRecorder.getState();
  player.pause();
  st().setPreviewMediaId(null);
  const from = frameRound(st().playhead, st().project.settings.fps);
  st().setPlayhead(from);
  let track = voiceTrack(st().project, st().activeTrackId, from);
  const chosen = st().project.tracks.find((x) => x.id === st().activeTrackId && x.kind === "audio");
  if (!track) {
    st().edit((d) => void (track = addTrack(d, "audio")));
  }
  const trackId = track!.id;
  if (chosen && chosen.id !== trackId) st().toast("info", i18n.t(chosen.locked ? "record.lockedTrack" : "record.otherTrack", { from: chosen.name, to: track!.name }));
  const s: Session = { peaks: [], startedAt: 0, offsets: [], heard: from, cancelled: false, failed: false };
  session = s;
  useRecorder.setState({ phase: "starting", trackId, from, extent: from });

  const dir = st().projectPath ? joinPath(dirname(st().projectPath!), "recordings") : undefined;
  let path: string;
  try {
    const started = await backend.recordStart({ dir, name: fileName(), device: settings.device || undefined, denoise: settings.denoise }, (e) => {
      if (e === "clipped") return st().toast("error", i18n.t("record.clipped"));
      if ("level" in e) return void s.peaks.push(e.level);
      if (session !== s || !s.startedAt) return; // failed to start: reported below
      s.failed = true;
      st().toast("error", i18n.t("record.failed", { error: e.failed }));
      if (useRecorder.getState().phase === "recording") player.pause();
      else s.cancelled = true;
    });
    path = started.path;
    s.startedAt = started.startedAt;
  } catch (e) {
    reset();
    st().toast("error", i18n.t("record.failed", { error: String(e) }));
    return;
  }

  // The microphone is already on: noise suppression settles, and the first word is not cut.
  const until = now() + settings.countIn * 1000;
  while (!s.cancelled && now() < until) {
    useRecorder.setState({ phase: "countIn", count: Math.ceil((until - now()) / 1000) });
    await new Promise((r) => setTimeout(r, 50));
  }
  // Anything that moved or replaced the timeline meanwhile calls it off too.
  if (s.cancelled || st().playing || Math.abs(st().playhead - from) > 1e-6 || !st().project.tracks.some((t) => t.id === trackId)) {
    await backend.recordStop(true).catch(() => {});
    reset();
    return;
  }

  useRecorder.setState({ phase: "recording", count: 0 });
  if (!settings.playSound) silenceProject(true, st().project);
  const trackIds = new Set(st().project.tracks.map((t) => t.id));
  const unsubscribe = useEditor.subscribe((cur, prev) => {
    if (prev.playing && !cur.playing) {
      unsubscribe();
      void finish(s, path, trackId, from, trackIds);
    } else if (cur.playhead > useRecorder.getState().extent) {
      useRecorder.setState({ extent: cur.playhead + 10 });
    }
  });
  player.record((t) => {
    // The clock stands still until the first sound is due.
    if (t > from + 0.05) s.offsets.push(t - now() / 1000);
    s.heard = t;
  });
}

/** Playback has stopped: closes the file and puts the take on the timeline. */
async function finish(s: Session, path: string, trackId: string, from: number, trackIds: Set<string>) {
  const st = useEditor.getState;
  const { settings } = useRecorder.getState();
  useRecorder.setState({ phase: "saving" });
  silenceProject(false, st().project);
  try {
    if (!s.offsets.length) {
      await backend.recordStop(true);
      return;
    }
    const duration = await backend.recordStop();
    const offset = median(s.offsets);
    const origin = s.startedAt / 1000 + offset - settings.syncMs / 1000;
    // To the frame the playhead stops on, so the next take starts right where this one ends.
    const take = takeOf(origin, from, frameRound(s.heard, st().project.settings.fps), duration);
    if (!take) return;
    // Another project was opened meanwhile: the file is kept, but has no place in this one.
    if (!st().project.tracks.some((t) => trackIds.has(t.id))) {
      st().toast("info", i18n.t("record.kept", { path }));
      return;
    }
    const [id] = await importFiles([path]);
    const media = id ? await whenSettled(id) : undefined;
    if (!media || media.status === "error") throw new Error(i18n.t("record.kept", { path }));
    let clipId: string | null = null;
    st().edit((d) => void (clipId = placeTake(d, media, trackId, take)));
    if (clipId) st().setSelection([clipId]);
    // Longer than the gap it was recorded into: say where it went.
    const p = st().project;
    const landed = p.tracks.find((x) => x.id === p.clips.find((c) => c.id === clipId)?.trackId);
    const aimed = p.tracks.find((x) => x.id === trackId);
    if (landed && aimed && landed !== aimed) st().toast("info", i18n.t("record.otherTrack", { from: aimed.name, to: landed.name }));
    if (!s.failed && s.peaks.slice(Math.floor(take.in / LEVEL_STEP)).every((p) => p < SILENT)) st().toast("error", i18n.t("record.silent"));
  } catch (e) {
    st().toast("error", e instanceof Error ? e.message : String(e));
  } finally {
    reset();
  }
}
