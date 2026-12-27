import { videoDir } from "@tauri-apps/api/path";
import { ask, open } from "@tauri-apps/plugin-dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "edit-shared/Icon";
import { ViewerSlot } from "../components/Viewer";
import type { OutputFormat, Reframe } from "edit-shared/engine/compositor";
import { CancelledError, exportProject, type ExportHandle, type ExportProgress, type ExportSettings } from "../engine/exporter";
import { RenderQueuePanel } from "../components/RenderQueuePanel";
import { runQueue, useRenderQueue } from "../engine/renderQueue";
import { uid } from "edit-shared/id";
import type { ChannelLayout } from "../model/audio";
import { player } from "../engine/player";
import { backend, joinPath } from "../lib/backend";
import { markedRange, projectDuration } from "edit-shared/model/ops";
import { formatDuration, timecode } from "edit-shared/model/time";
import { useEditor } from "../store/editor";

type Codec = "h264" | "hevc" | "av1";
type QualityChoice = "max" | "high" | "medium" | "low" | "bitrate";
type Orientation = "landscape" | "portrait" | "square";

const ENCODER_LABELS: Record<string, string> = {
  nvenc: "NVIDIA NVENC",
  qsv: "Intel Quick Sync",
  amf: "AMD AMF",
  libx264: "Software (x264)",
  libx265: "Software (x265)",
};

const codecOf = (enc: string): Codec => (enc.startsWith("hevc") || enc === "libx265" ? "hevc" : enc.startsWith("av1") ? "av1" : "h264");
const encoderLabel = (enc: string) => ENCODER_LABELS[enc] ?? ENCODER_LABELS[enc.split("_")[1]] ?? enc;

const RESOLUTIONS: Record<Orientation, [number, number][]> = {
  landscape: [[3840, 2160], [2560, 1440], [1920, 1080], [1280, 720], [854, 480]],
  portrait: [[2160, 3840], [1440, 2560], [1080, 1920], [720, 1280]],
  square: [[2160, 2160], [1080, 1080], [720, 720]],
};

interface Preset {
  id: string;
  width: number;
  height: number;
  quality: QualityChoice;
  audio: number;
  /** Suggested bitrate (Mbit/s) when switching to bitrate mode. */
  mbps: number;
  /** Platform length limit in seconds, for a warning. */
  maxSeconds?: number;
}

const PRESETS: Preset[] = [
  { id: "youtube4k", width: 3840, height: 2160, quality: "high", audio: 320, mbps: 45 },
  { id: "youtube1080", width: 1920, height: 1080, quality: "high", audio: 320, mbps: 12 },
  { id: "shorts", width: 1080, height: 1920, quality: "high", audio: 320, mbps: 12, maxSeconds: 180 },
  { id: "instagram", width: 1080, height: 1350, quality: "high", audio: 256, mbps: 10 },
  { id: "square", width: 1080, height: 1080, quality: "high", audio: 256, mbps: 8 },
];

const orientationOf = (w: number, h: number): Orientation => (w === h ? "square" : w > h ? "landscape" : "portrait");
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

const FOLDER_KEY = "videoedit.exportFolder";
const SETTINGS_KEY = "videoedit.deliver";
const sanitizeFileName = (name: string) => name.replace(/[<>:"/\\|?*]+/g, "_").trim() || "export";

interface Saved {
  width?: number;
  height?: number;
  reframe?: Reframe;
  offset?: number;
  quality?: QualityChoice;
  mbps?: number;
  audio?: number;
  codec?: Codec;
  preset?: string;
  channels?: ChannelLayout;
  /** Target LUFS, or 0 for no normalisation. */
  loudness?: number;
}

/** A user-saved preset: every output setting under a name. */
interface CustomPreset {
  id: string;
  name: string;
  width: number;
  height: number;
  quality: QualityChoice;
  mbps: number;
  audio: number;
  codec: Codec;
  reframe: Reframe;
  offset: number;
  channels: ChannelLayout;
}

const PRESETS_KEY = "videoedit.customPresets";

function loadCustomPresets(): CustomPreset[] {
  try {
    return JSON.parse(localStorage.getItem(PRESETS_KEY) ?? "[]") as CustomPreset[];
  } catch {
    return [];
  }
}

function storeCustomPresets(list: CustomPreset[]) {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(list));
  } catch {
    // Presets last for this session only.
  }
}

function loadSaved(): Saved {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Saved;
  } catch {
    return {};
  }
}

type RenderState =
  | { phase: "idle" }
  | { phase: "rendering"; progress: ExportProgress | null }
  | { phase: "done"; path: string; seconds: number }
  | { phase: "error"; message: string };

export function DeliverPage() {
  const { t } = useTranslation();
  const project = useEditor((s) => s.project);
  const duration = projectDuration(project);
  const saved = useMemo(loadSaved, []);
  const [encoders, setEncoders] = useState<string[] | null>(null);
  const [codec, setCodec] = useState<Codec>(saved.codec ?? "h264");
  const [encoder, setEncoder] = useState("");
  const [quality, setQuality] = useState<QualityChoice>(saved.quality ?? "high");
  const [mbps, setMbps] = useState(saved.mbps ?? 12);
  const [audioBitrate, setAudioBitrate] = useState(saved.audio ?? 320);
  const [width, setWidth] = useState(saved.width ?? project.settings.width);
  const [height, setHeight] = useState(saved.height ?? project.settings.height);
  const [reframe, setReframe] = useState<Reframe>(saved.reframe ?? "blur");
  const [offset, setOffset] = useState(saved.offset ?? 0);
  const [preset, setPreset] = useState<string>(saved.preset ?? "");
  const [channels, setChannels] = useState<ChannelLayout>(saved.channels ?? "stereo");
  const [loudness, setLoudness] = useState(saved.loudness ?? -14);
  const [customPresets, setCustomPresets] = useState<CustomPreset[]>(loadCustomPresets);
  const [presetName, setPresetName] = useState<string | null>(null);
  const queueRunning = useRenderQueue((q) => q.running);
  const queued = useRenderQueue((q) => q.jobs.filter((j) => j.status === "queued").length);
  const marked = markedRange(project);
  const [useRange, setUseRange] = useState(true);
  const range = useRange && marked ? marked : { from: 0, to: duration };
  const [fileName, setFileName] = useState(project.name);
  const [folder, setFolder] = useState(() => {
    try {
      return localStorage.getItem(FOLDER_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [state, setState] = useState<RenderState>({ phase: "idle" });
  const handle = useRef<ExportHandle | null>(null);

  useEffect(() => {
    backend.detectEncoders().then(setEncoders, () => setEncoders(["libx264"]));
    if (!folder) videoDir().then(setFolder, () => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try {
      const s: Saved = { width, height, reframe, offset, quality, mbps, audio: audioBitrate, codec, preset, channels, loudness };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    } catch {
      // Settings simply are not remembered.
    }
  }, [width, height, reframe, offset, quality, mbps, audioBitrate, codec, preset, channels, loudness]);

  const forCodec = (encoders ?? []).filter((e) => codecOf(e) === codec);
  useEffect(() => {
    if (!forCodec.includes(encoder)) setEncoder(forCodec[0] ?? "");
  }, [codec, encoders]); // eslint-disable-line react-hooks/exhaustive-deps

  const outW = even(width);
  const outH = even(height);
  const aspectDiffers = Math.abs(outW / outH - project.settings.width / project.settings.height) > 1e-3;
  const format: OutputFormat = useMemo(() => ({ width: outW, height: outH, reframe, offset }), [outW, outH, reframe, offset]);
  const setOutputFormat = useEditor((s) => s.setOutputFormat);
  useEffect(() => setOutputFormat(format), [format, setOutputFormat]);
  const orientation = orientationOf(outW, outH);
  const activePreset = PRESETS.find((p) => p.id === preset && p.width === outW && p.height === outH);
  const tooLong = activePreset?.maxSeconds !== undefined && range.to - range.from > activePreset.maxSeconds;

  const outputPath = folder ? joinPath(folder, `${sanitizeFileName(fileName)}.mp4`) : "";
  const rendering = state.phase === "rendering" || queueRunning;

  const applyPreset = (p: Preset) => {
    setPreset(p.id);
    setWidth(p.width);
    setHeight(p.height);
    setQuality(p.quality);
    setMbps(p.mbps);
    setAudioBitrate(p.audio);
    setCodec("h264");
  };

  // The preset stays chosen: it is highlighted whenever the size matches it again.
  const setResolution = (w: number, h: number) => {
    setWidth(w);
    setHeight(h);
  };

  const chooseFolder = async () => {
    const dir = await open({ directory: true, defaultPath: folder || undefined });
    if (typeof dir === "string") {
      setFolder(dir);
      try {
        localStorage.setItem(FOLDER_KEY, dir);
      } catch {
        // Not remembered across sessions.
      }
    }
  };

  /** Every output setting as an export job (for rendering now or queueing). */
  const currentSettings = (over: Partial<{ width: number; height: number; quality: QualityChoice; mbps: number; audio: number; suffix: string }> = {}): ExportSettings => {
    const q = over.quality ?? quality;
    const name = sanitizeFileName(fileName) + (over.suffix ? `_${over.suffix}` : "");
    return {
      output: joinPath(folder, `${name}.mp4`),
      encoder,
      quality: q === "bitrate" ? "high" : q,
      videoBitrate: q === "bitrate" ? Math.round((over.mbps ?? mbps) * 1000) : undefined,
      audioBitrate: over.audio ?? audioBitrate,
      range,
      format: { width: even(over.width ?? width), height: even(over.height ?? height), reframe, offset },
      channels,
      loudness: loudness || null,
    };
  };

  /** Adds a built-in preset as its own job (file name gets the preset id), keeping the H.264 encoder. */
  const queuePreset = (p: Preset) => {
    const h264 = (encoders ?? []).find((e) => codecOf(e) === "h264") ?? "libx264";
    useRenderQueue.getState().add(t(`deliver.preset.${p.id}`), {
      ...currentSettings({ width: p.width, height: p.height, quality: p.quality, mbps: p.mbps, audio: p.audio, suffix: p.id }),
      encoder: h264,
    });
  };

  const applyCustom = (c: CustomPreset) => {
    setPreset(c.id);
    setWidth(c.width);
    setHeight(c.height);
    setQuality(c.quality);
    setMbps(c.mbps);
    setAudioBitrate(c.audio);
    setCodec(c.codec);
    setReframe(c.reframe);
    setOffset(c.offset);
    setChannels(c.channels);
  };

  const saveCustom = (name: string) => {
    const preset: CustomPreset = { id: uid(), name, width: outW, height: outH, quality, mbps, audio: audioBitrate, codec, reframe, offset, channels };
    const list = [...customPresets, preset];
    setCustomPresets(list);
    storeCustomPresets(list);
    setPreset(preset.id);
  };

  const deleteCustom = (id: string) => {
    const list = customPresets.filter((c) => c.id !== id);
    setCustomPresets(list);
    storeCustomPresets(list);
  };

  const render = async () => {
    if (!outputPath || !encoder) return;
    if (await backend.fileExists(outputPath)) {
      if (!(await ask(t("deliver.overwrite", { path: outputPath }), { title: "VideoEdit", kind: "warning" }))) return;
    }
    player.pause();
    const h: ExportHandle = { cancelled: false };
    handle.current = h;
    setState({ phase: "rendering", progress: null });
    const started = performance.now();
    try {
      const path = await exportProject(
        useEditor.getState().project,
        { ...currentSettings(), output: outputPath },
        h,
        (progress) => setState({ phase: "rendering", progress }),
      );
      setState({ phase: "done", path, seconds: (performance.now() - started) / 1000 });
    } catch (e) {
      setState(e instanceof CancelledError ? { phase: "idle" } : { phase: "error", message: String(e) });
    } finally {
      handle.current = null;
    }
  };

  const progress = state.phase === "rendering" ? state.progress : null;
  const pct = progress ? (progress.frame / progress.total) * 100 : 0;
  const fps = project.settings.fps;
  const resolutionList = RESOLUTIONS[orientation];
  const listed = resolutionList.some(([w, h]) => w === outW && h === outH);

  return (
    <div className="deliver-page">
      <section className="panel render-settings">
        <div className="panel-head">
          <h2>{t("deliver.renderSettings")}</h2>
        </div>
        <div className="form-scroll">
          <section className="form-section">
            <h3>{t("deliver.presets")}</h3>
            <div className="preset-grid">
              {PRESETS.map((p) => (
                <div key={p.id} className="preset-wrap">
                  <button className={`preset ${activePreset?.id === p.id ? "active" : ""}`} onClick={() => applyPreset(p)} disabled={rendering}>
                    <span className={`preset-shape ${orientationOf(p.width, p.height)}`} />
                    <span className="preset-name">{t(`deliver.preset.${p.id}`)}</span>
                    <span className="preset-size">
                      {p.width}×{p.height}
                    </span>
                  </button>
                  <button className="preset-queue" title={t("queue.addPreset")} onClick={() => queuePreset(p)} disabled={!folder || !duration}>
                    +
                  </button>
                </div>
              ))}
              {customPresets.map((c) => (
                <div key={c.id} className="preset-wrap">
                  <button className={`preset custom ${preset === c.id && c.width === outW && c.height === outH ? "active" : ""}`} onClick={() => applyCustom(c)} disabled={rendering}>
                    <span className={`preset-shape ${orientationOf(c.width, c.height)}`} />
                    <span className="preset-name">{c.name}</span>
                    <span className="preset-size">
                      {c.width}×{c.height}
                    </span>
                  </button>
                  <button className="preset-queue delete" title={t("queue.deletePreset")} onClick={() => deleteCustom(c.id)}>
                    ×
                  </button>
                </div>
              ))}
            </div>
            {presetName === null ? (
              <button className="btn small" onClick={() => setPresetName("")} disabled={rendering}>
                <Icon name="plus" size={12} /> {t("queue.savePreset")}
              </button>
            ) : (
              <div className="input-button">
                <input
                  autoFocus
                  value={presetName}
                  placeholder={t("queue.presetName")}
                  onChange={(e) => setPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && presetName.trim()) {
                      saveCustom(presetName.trim());
                      setPresetName(null);
                    }
                    if (e.key === "Escape") setPresetName(null);
                  }}
                />
                <button
                  className="btn"
                  disabled={!presetName.trim()}
                  onClick={() => {
                    saveCustom(presetName.trim());
                    setPresetName(null);
                  }}
                >
                  {t("queue.save")}
                </button>
              </div>
            )}
          </section>

          <section className="form-section">
            <h3>{t("deliver.output")}</h3>
            <label className="field">
              <span>{t("deliver.fileName")}</span>
              <div className="input-suffix">
                <input value={fileName} onChange={(e) => setFileName(e.target.value)} disabled={rendering} spellCheck={false} />
                <span>.mp4</span>
              </div>
            </label>
            <label className="field">
              <span>{t("deliver.location")}</span>
              <div className="input-button">
                <input value={folder} onChange={(e) => setFolder(e.target.value)} disabled={rendering} spellCheck={false} />
                <button className="btn" onClick={chooseFolder} disabled={rendering}>
                  {t("deliver.browse")}
                </button>
              </div>
            </label>
          </section>

          <section className="form-section">
            <h3>{t("deliver.frame")}</h3>
            <div className="segmented">
              {(["landscape", "portrait", "square"] as Orientation[]).map((o) => (
                <button
                  key={o}
                  className={orientation === o ? "active" : ""}
                  disabled={rendering}
                  onClick={() => {
                    if (o === orientation) return;
                    const [w, h] = o === "square" ? [Math.min(outW, outH), Math.min(outW, outH)] : o === "portrait" ? [Math.min(outW, outH), Math.max(outW, outH)] : [Math.max(outW, outH), Math.min(outW, outH)];
                    const list = RESOLUTIONS[o];
                    const match = list.find(([lw, lh]) => lw === w && lh === h) ?? list.find(([lw, lh]) => Math.min(lw, lh) === Math.min(w, h)) ?? list[0];
                    setResolution(match[0], match[1]);
                  }}
                >
                  <span className={`preset-shape ${o}`} /> {t(`deliver.orientation.${o}`)}
                </button>
              ))}
            </div>
            <label className="field">
              <span>{t("inspector.resolution")}</span>
              <select
                value={listed ? `${outW}x${outH}` : "custom"}
                disabled={rendering}
                onChange={(e) => {
                  const [w, h] = e.target.value.split("x").map(Number);
                  if (w && h) setResolution(w, h);
                }}
              >
                {resolutionList.map(([w, h]) => (
                  <option key={`${w}x${h}`} value={`${w}x${h}`}>
                    {w}×{h}
                    {w === project.settings.width && h === project.settings.height ? ` (${t("deliver.timeline")})` : ""}
                  </option>
                ))}
                <option value="custom">{t("settings.custom")}</option>
              </select>
            </label>
            <div className="field-row">
              <label className="field">
                <span>{t("settings.width")}</span>
                <input type="number" min={2} step={2} value={width} disabled={rendering} onChange={(e) => setResolution(Number(e.target.value), height)} />
              </label>
              <label className="field">
                <span>{t("settings.height")}</span>
                <input type="number" min={2} step={2} value={height} disabled={rendering} onChange={(e) => setResolution(width, Number(e.target.value))} />
              </label>
            </div>
            <button className="btn small" disabled={rendering} onClick={() => setResolution(project.settings.width, project.settings.height)}>
              {t("deliver.matchTimeline")} ({project.settings.width}×{project.settings.height})
            </button>
            {aspectDiffers && (
              <>
                <label className="field">
                  <span>{t("deliver.reframe")}</span>
                  <select value={reframe} onChange={(e) => setReframe(e.target.value as Reframe)} disabled={rendering}>
                    <option value="blur">{t("deliver.reframeBlur")}</option>
                    <option value="fill">{t("deliver.reframeFill")}</option>
                    <option value="fit">{t("deliver.reframeFit")}</option>
                  </select>
                </label>
                {reframe === "fill" && (
                  <label className="field">
                    <span>{t("deliver.cropPosition")}</span>
                    <input
                      className="range"
                      type="range"
                      min={-1}
                      max={1}
                      step={0.01}
                      value={offset}
                      disabled={rendering}
                      onChange={(e) => setOffset(Number(e.target.value))}
                      onDoubleClick={() => setOffset(0)}
                    />
                  </label>
                )}
                <p className="field-hint">{t("deliver.reframeHint")}</p>
              </>
            )}
            <div className="info-row">
              <span>{t("inspector.frameRate")}</span>
              <span>{fps} fps</span>
            </div>
          </section>

          <section className="form-section">
            <h3>{t("deliver.video")}</h3>
            <label className="field">
              <span>{t("deliver.codec")}</span>
              <select value={codec} onChange={(e) => setCodec(e.target.value as Codec)} disabled={rendering}>
                <option value="h264">H.264 (MP4)</option>
                <option value="hevc" disabled={!encoders?.some((e) => codecOf(e) === "hevc")}>
                  H.265 / HEVC (MP4)
                </option>
                <option value="av1" disabled={!encoders?.some((e) => codecOf(e) === "av1")}>
                  AV1 (MP4)
                </option>
              </select>
            </label>
            <label className="field">
              <span>{t("deliver.encoder")}</span>
              <select value={encoder} onChange={(e) => setEncoder(e.target.value)} disabled={rendering || !encoders}>
                {!encoders && <option>{t("deliver.detecting")}</option>}
                {forCodec.map((e) => (
                  <option key={e} value={e}>
                    {encoderLabel(e)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t("deliver.quality")}</span>
              <select value={quality} onChange={(e) => setQuality(e.target.value as QualityChoice)} disabled={rendering}>
                <option value="max">{t("deliver.qualityMax")}</option>
                <option value="high">{t("deliver.qualityHigh")}</option>
                <option value="medium">{t("deliver.qualityMedium")}</option>
                <option value="low">{t("deliver.qualityLow")}</option>
                <option value="bitrate">{t("deliver.qualityBitrate")}</option>
              </select>
            </label>
            {quality === "bitrate" && (
              <label className="field">
                <span>{t("deliver.videoBitrate")}</span>
                <div className="input-suffix">
                  <input type="number" min={1} max={400} step={1} value={mbps} disabled={rendering} onChange={(e) => setMbps(Math.max(1, Number(e.target.value)))} />
                  <span>Mbit/s</span>
                </div>
              </label>
            )}
          </section>

          <section className="form-section">
            <h3>{t("deliver.audio")}</h3>
            <label className="field">
              <span>{t("deliver.audioBitrate")}</span>
              <select value={audioBitrate} onChange={(e) => setAudioBitrate(Number(e.target.value))} disabled={rendering}>
                {[128, 192, 256, 320].map((b) => (
                  <option key={b} value={b}>
                    AAC {b} kbps
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t("deliver.channels")}</span>
              <select value={channels} onChange={(e) => setChannels(e.target.value as ChannelLayout)} disabled={rendering}>
                <option value="stereo">{t("deliver.channelsStereo")}</option>
                <option value="dualMono">{t("deliver.channelsDualMono")}</option>
                <option value="mono">{t("deliver.channelsMono")}</option>
              </select>
            </label>
            <label className="field">
              <span>{t("deliver.loudness")}</span>
              <select value={loudness} onChange={(e) => setLoudness(Number(e.target.value))} disabled={rendering} title={t("deliver.loudnessHint")}>
                <option value={-14}>{t("deliver.loudness14")}</option>
                <option value={-16}>{t("deliver.loudness16")}</option>
                <option value={-23}>{t("deliver.loudness23")}</option>
                <option value={0}>{t("deliver.loudnessOff")}</option>
              </select>
            </label>
          </section>

          <section className="form-section">
            <h3>{t("deliver.range")}</h3>
            <label className="radio">
              <input type="radio" checked={!useRange || !marked} onChange={() => setUseRange(false)} disabled={rendering} />
              <span>{t("deliver.entireTimeline")}</span>
            </label>
            <label className={`radio ${marked ? "" : "disabled"}`}>
              <input type="radio" checked={useRange && !!marked} onChange={() => setUseRange(true)} disabled={rendering || !marked} />
              <span>
                {t("deliver.inOutRange")}
                {marked && <span className="muted"> · {timecode(marked.from, fps)} – {timecode(marked.to, fps)}</span>}
              </span>
            </label>
            {!marked && <p className="field-hint">{t("deliver.rangeHint")}</p>}
          </section>
        </div>

        <div className="render-box">
          <div className="info-row">
            <span>{t("deliver.renderLength")}</span>
            <span>{timecode(Math.max(0, range.to - range.from), fps)}</span>
          </div>
          <div className="info-row">
            <span>{t("deliver.outputSize")}</span>
            <span>
              {outW}×{outH} · {codec.toUpperCase()}
            </span>
          </div>
          {tooLong && (
            <div className="render-result warning">
              <Icon name="alert" />
              <span>{t("deliver.tooLong", { max: formatDuration(activePreset!.maxSeconds!) })}</span>
            </div>
          )}
          {state.phase === "rendering" && (
            <div className="render-progress">
              <div className="progress-bar">
                <div style={{ width: `${pct}%` }} />
              </div>
              <div className="progress-meta">
                <span>{progress ? `${progress.frame} / ${progress.total}` : t("deliver.starting")}</span>
                {progress && (
                  <span>
                    {progress.speed.toFixed(1)} fps · {t("deliver.eta")} {formatDuration(progress.eta)}
                  </span>
                )}
              </div>
            </div>
          )}
          {state.phase === "done" && (
            <div className="render-result success">
              <Icon name="check" />
              <span>{t("deliver.done", { seconds: state.seconds.toFixed(1) })}</span>
              <button className="btn small" onClick={() => backend.reveal(state.path)}>
                <Icon name="reveal" size={12} /> {t("deliver.showInFolder")}
              </button>
            </div>
          )}
          {state.phase === "error" && (
            <div className="render-result error">
              <Icon name="alert" />
              <pre>{state.message}</pre>
            </div>
          )}
          {rendering ? (
            <button className="btn danger wide" onClick={() => handle.current && (handle.current.cancelled = true)}>
              {t("common.cancel")}
            </button>
          ) : (
            <div className="render-buttons">
              <button className="btn primary" disabled={range.to - range.from <= 0 || !encoder || !outputPath} onClick={render}>
                <Icon name="export" size={14} /> {t("deliver.render")}
              </button>
              <button
                className="btn"
                disabled={range.to - range.from <= 0 || !encoder || !outputPath}
                onClick={() => useRenderQueue.getState().add(activePreset ? t(`deliver.preset.${activePreset.id}`) : customPresets.find((c) => c.id === preset)?.name ?? `${outW}×${outH}`, currentSettings())}
                title={t("queue.addHint")}
              >
                <Icon name="plus" size={14} /> {t("queue.add")}
              </button>
            </div>
          )}
          {queued > 0 && !rendering && (
            <button className="btn wide" onClick={() => void runQueue()}>
              <Icon name="export" size={14} /> {t("queue.renderAll", { n: queued })}
            </button>
          )}
          {!duration && <p className="hint">{t("deliver.emptyTimeline")}</p>}
        </div>
      </section>
      <div className="deliver-right">
        <ViewerSlot output={format} />
        <RenderQueuePanel />
      </div>
    </div>
  );
}
