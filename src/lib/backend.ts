// Typed wrappers around the Rust commands.
import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { MediaKind } from "edit-shared/model/project";

export interface ProbeResult {
  kind: MediaKind;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  size: number;
}

export interface AudioSegment {
  path: string;
  sourceIn: number;
  duration: number;
  start: number;
  volume: number;
  /** FFmpeg expression of t (seconds into the segment) when gain changes over time. */
  volumeExpr?: string;
  /** Index of the track bus (audio tracks in order). */
  bus: number;
  /** Extra FFmpeg filters for this clip alone (its pan). */
  filter?: string;
  /** Playback speed: `duration` is on the timeline, the source is read `speed` times as long. */
  speed?: number;
  /** Noise reduction filters on the source sound (run with a pre-roll, like the preview). */
  denoise?: string;
  /** Pitch shift, semitones (length unchanged), and whether to keep the formants. */
  pitch?: number;
  formant?: boolean;
}

export interface ExportJob {
  /** Raw frames as sent: RGBA bottom-up (flipVertical) or yuv420p top-down. */
  inputFormat?: "rgba" | "yuv420p";
  output: string;
  width: number;
  height: number;
  fpsNum: number;
  fpsDen: number;
  duration: number;
  encoder: string;
  quality: "max" | "high" | "medium" | "low";
  videoBitrate?: number;
  audioBitrate: number;
  flipVertical?: boolean;
  audio: AudioSegment[];
  buses: string[];
  master: string;
  audioChannels?: number;
}

/** What the recorder reports: the peak (0..1) of each 50 ms, that the microphone is overdriven (once), or why it ended. */
export type RecordEvent = { level: number } | "clipped" | { failed: string };

export const backend = {
  /** The project the program was started with (double-click on the file). */
  startupFile: () => invoke<string | null>("startup_file"),
  /** Tells other running copies of the program which project file is open here. */
  sessionProject: (path: string | null) => invoke<void>("session_project", { path }),
  openElsewhere: (path: string) => invoke<boolean>("open_elsewhere", { path }),
  /** How many more recovery copies crashed programs left behind. */
  autosaveWaiting: () => invoke<number>("autosave_waiting"),
  probe: (path: string) => invoke<ProbeResult>("probe_media", { path }),
  thumbnail: (path: string, time: number) => invoke<string>("media_thumbnail", { path, time }),
  audioPeak: (path: string, start: number, duration: number) => invoke<number>("audio_peak", { path, start, duration }),
  /** Interleaved stereo float32 samples at 48 kHz, optionally filtered and stretched to `speed` (same pitch). */
  audioChunk: (path: string, start: number, duration: number, filter?: string, speed?: number, pitch?: number, formant?: boolean) =>
    invoke<ArrayBuffer>("audio_chunk", { path, start, duration, filter, speed, pitch, formant }),
  /** A stretch of a file rendered backwards into the cache; returns its path. */
  reverseMedia: (path: string, start: number, duration: number, fps: number, hasVideo: boolean, hasAudio: boolean) =>
    invoke<string>("reverse_media", { path, start, duration, fps, hasVideo, hasAudio }),
  /** RMS level in dB of every 20 ms of a file's sound (float32). */
  audioLevels: (path: string) => invoke<ArrayBuffer>("audio_levels", { path }),
  audioPeaks: (path: string) => invoke<ArrayBuffer>("audio_peaks", { path }),
  waveform: (path: string) => invoke<string>("media_waveform", { path }),
  optimize: (path: string, hasVideo: boolean) => invoke<string>("optimize_media", { path, hasVideo }),
  detectEncoders: () => invoke<string[]>("detect_encoders"),
  /** Font families installed in Windows, sorted. */

  readText: (path: string) => invoke<string>("read_text_file", { path }),
  writeText: (path: string, contents: string) => invoke<void>("write_text_file", { path, contents }),
  fileExists: (path: string) => invoke<boolean>("file_exists", { path }),
  /** False when an existing file is locked (e.g. open in a player). */
  fileWritable: (path: string) => invoke<boolean>("file_writable", { path }),
  /** Saves pasted image bytes as `name` in `dir` (default: the app's "pasted" folder); returns the path. */
  savePastedImage: (bytes: Uint8Array, name: string, dir?: string) =>
    invoke<string>("save_pasted_image", bytes, { headers: { "x-name": encodeURIComponent(name), "x-dir": encodeURIComponent(dir ?? "") } }),
  /** The clipboard's image as PNG bytes, read natively (Linux: WebKitGTK hides it from paste events); empty when none. */
  clipboardImage: async () => new Uint8Array(await invoke<ArrayBuffer>("clipboard_image")),
  /** Measures a job's mix and returns the master filter bringing it to `target` LUFS ("" when silent). */
  loudnessFilter: (job: ExportJob, target: number) => invoke<string>("loudness_filter", { job, target }),
  autosaveWrite: (contents: string) => invoke<void>("autosave_write", { contents }),
  autosaveRead: () => invoke<string | null>("autosave_read"),
  autosaveClear: () => invoke<void>("autosave_clear"),
  reveal: (path: string) => invoke<void>("reveal_in_explorer", { path }),

  exportStart: (job: ExportJob) => invoke<void>("export_start", { job }),
  /** Sent as a raw IPC body: no JSON encoding of the pixels. */
  exportFrame: (rgba: Uint8Array) => invoke<void>("export_frame", rgba),
  frameServer: () => invoke<{ port: number; token: string } | null>("frame_server"),
  exportFinish: () => invoke<string>("export_finish"),
  exportCancel: () => invoke<void>("export_cancel"),

  /** Microphones, without the default one; empty when they cannot be listed. */
  recordDevices: () => invoke<{ id: string; name: string }[]>("record_devices"),
  /** The microphone's sensitivity, dB (the system's input volume); rejects where the program cannot reach it. */
  micVolume: (device?: string) => invoke<number>("mic_volume", { device }),
  micSetVolume: (db: number, device?: string) => invoke<void>("mic_set_volume", { device, db }),
  /** Reports the microphone's levels, recording nothing; returns the function that ends it. */
  micMonitor: (device: string | undefined, onEvent: (e: RecordEvent) => void) => {
    const events = new Channel<RecordEvent>();
    events.onmessage = onEvent;
    void invoke("mic_monitor_start", { device, events });
    return () => void invoke("mic_monitor_stop");
  },
  /** Records the microphone into `name` in `dir` (default: the app's "recordings" folder); resolves once sound comes in. */
  recordStart: (o: { dir?: string; name: string; device?: string; denoise: boolean }, onEvent: (e: RecordEvent) => void) => {
    const events = new Channel<RecordEvent>();
    events.onmessage = onEvent;
    return invoke<{ path: string; startedAt: number }>("record_start", { ...o, events });
  },
  /** Ends the recording; resolves with its length in seconds. `discard` deletes the file. */
  recordStop: (discard = false) => invoke<number>("record_stop", { discard }),

  selftestConfig: () => invoke<string | null>("selftest_config"),
  selftestReport: (report: string) => invoke<void>("selftest_report", { report }),
};

/** URL the WebView can load a local file from. */
export const fileUrl = (path: string) => convertFileSrc(path);

export const basename = (path: string) => path.split(/[\\/]/).pop() ?? path;
export const dirname = (path: string) => path.replace(/[\\/][^\\/]*$/, "");
/** Joins a folder and a name with the folder's own separator ("\\" on Windows, "/" elsewhere). */
export const joinPath = (dir: string, name: string) => {
  const sep = dir.includes("\\") && !dir.includes("/") ? "\\" : "/";
  return `${dir.replace(/[\\/]+$/, "")}${sep}${name}`;
};
