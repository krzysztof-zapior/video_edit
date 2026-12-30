// End-to-end self-test used during development: import → timeline → export → probe.
// Enabled only when VIDEOEDIT_SELFTEST points at a JSON config:
//   { "files": ["C:\\clip.mp4", ...], "output": "C:\\out.mp4", "encoder": "h264_nvenc" }
import { exportProject, type ExportProgress } from "../engine/exporter";
import { runQueue, useRenderQueue } from "../engine/renderQueue";
import { importVideoPadFile, openProjectFile, saveProjectFile } from "../lib/commands";
import { serializeProject } from "../model/projectFile";
import { newProject } from "edit-shared/model/ops";
import type { ChannelLayout } from "../model/audio";
import { backend } from "../lib/backend";
import { importFiles, whenSettled } from "../media/importer";
import { Compositor, type OutputFormat, renderCanvas } from "edit-shared/engine/compositor";
import { player } from "../engine/player";
import { toggleRecording, useRecorder } from "../engine/recorder";
import { canDecode, decoderConfig, readPackets, videoIndex } from "edit-shared/engine/videoIndex";
import { copyFrame, FrameSource, frameStats } from "edit-shared/engine/frameSource";
import { useSeparateRecentList } from "../lib/recent";
import { showRecentMenu } from "../components/RecentMenu";
import { sharedAudioContext } from "../engine/sources";
import { addTrack, findClip, findMedia, insertMedia, tracksOf } from "edit-shared/model/ops";
import { insertShape, type ShapePreset } from "../model/shapes";
import { insertTitle, type TitleTemplate } from "../model/titles";
import { addNote, newNote } from "../model/notes";
import { neutralGrade } from "edit-shared/model/grade";
import { defaultEq } from "../model/audio";
import { lookPath, type LookId } from "edit-shared/model/looks";
import { clipEnd } from "edit-shared/model/time";
import { cmdLookTransition } from "../lib/commands";
import { setTransition } from "edit-shared/model/transitions";
import type { TransitionKind } from "edit-shared/model/project";
import { useEditor } from "../store/editor";

interface Config {
  files: string[];
  output: string;
  encoder?: string;
  /** Build the timeline, switch to this page and stay open instead of exporting. */
  uiOnly?: "media" | "edit" | "color" | "audio" | "deliver";
  /** Render these jobs through the render queue instead of a single export. */
  queue?: { label: string; width: number; height: number; channels?: ChannelLayout; suffix: string }[];
  /** Save the project, start a new one, reopen the file and compare before exporting. */
  roundtrip?: string;
  /** Start playback after building the UI (to see meters). */
  play?: boolean;
  /** Render only this timeline range (exercises in/out export). */
  range?: { from: number; to: number };
  /** Add fades, motion, Ken Burns and volume keyframes to the generated timeline. */
  animate?: boolean;
  /** Put transitions on every cut and add titles. */
  transitions?: string[];
  titles?: string[];
  /** Shape presets to add, each on a new track from 0 s. */
  shapes?: string[];
  /** Output size/framing different from the timeline. */
  format?: OutputFormat;
  quality?: "max" | "high" | "medium" | "low";
  /** Normalise the mix to this many LUFS. */
  loudness?: number;
  /** Timeline format to set before building the timeline. */
  timeline?: { width: number; height: number; defaultFit?: "fit" | "fill" };
  /** Grade V1 clips: first black-and-white, second -1 EV, stills through this .cube LUT. */
  grades?: { lut?: string };
  /** First V1 clip fades from B&W to colour; `still` look on the image; look transition at a time. */
  looks?: { still?: string; transitionAt?: number };
  /** Mixer: A1 pan, A2 high-pass frequency, master gain. */
  mix?: { a1Pan?: number; a2HighPass?: number; master?: number };
  /** Add sample names, colours, notes, descriptions and a marker. */
  notes?: boolean;
  /** Library tab to open (media, titles, transitions, notes). */
  poolTab?: string;
  /** Start the Edit viewer in output framing. */
  viewOutput?: boolean;
  /** Deliver page settings to preload (same shape the page remembers). */
  deliver?: Record<string, unknown>;
  /** In uiOnly runs: play from `playheadAt` for this many seconds, then report preview audio timing and exit. */
  playFor?: number;
  /** With `playFor`: then jump this many seconds back while playing and log what the decoders do for 4 s. */
  seekBack?: number;
  /** In uiOnly runs: record a voiceover from `at` for `seconds`, report where the take landed and exit. */
  record?: { at: number; seconds: number; device?: string; denoise?: boolean; countIn?: number };
  /** In uiOnly runs: open the recent projects menu (for a screenshot). */
  showRecent?: boolean;
  /** Edit page right panel tab to open (inspector, mixer). */
  inspectorTab?: string;
  /** In uiOnly runs: put the playhead here and select the clips under it. */
  playheadAt?: number;
  /** Export through <video> elements only (to compare with WebCodecs frames). */
  legacyVideo?: boolean;
  /** Send RGBA frames and let FFmpeg convert them (to compare with GPU yuv420p). */
  legacyReadback?: boolean;
  playDuring?: number;
  redrawDuring?: boolean;
  restartAt?: number;
  /** Render through the Deliver page's own button into `output` (the whole timeline, with the page's settings). */
  deliverRender?: boolean;
  /** Delay (ms) accepting each of the first 60 frames, as when FFmpeg is slow to start. */
  slowStart?: number;
  /** Stage 9 probe: index and WebCodecs-decode a keyframe group of every video, then report. */
  webcodecs?: boolean;
  /** Import this VideoPad project instead of building a timeline from `files`. */
  vpj?: string;
  /** Open this .vproj (read only) instead of building a timeline from `files`. */
  project?: string;
  /** Output times (seconds) to extract thumbnails at. */
  sampleAt?: number[];
}

let active = false;

/** In self-test runs, a render crash ends the run with the error as its report. */
export async function reportCrash(text: string) {
  if (frameStats.lastStall) text += `\ndecoder stall: ${frameStats.lastStall}`;
  if (active) await backend.selftestReport(`RESULT: CRASHED
${text}`);
}

/** Runs the self-test if configured; resolves true when it ran. */
export async function runSelftest(): Promise<boolean> {
  const raw = await backend.selftestConfig();
  if (!raw) return false;
  active = true;
  useSeparateRecentList();
  window.addEventListener("error", (e) => void reportCrash(`${e.message}
${e.error?.stack ?? ""}`));
  window.addEventListener("unhandledrejection", (e) => void reportCrash(String(e.reason?.stack ?? e.reason)));
  void execute(raw);
  return true;
}

async function execute(raw: string) {
  const cfg = JSON.parse(raw) as Config;
  const log: string[] = [];
  const started = performance.now();
  const elapsed = () => `${((performance.now() - started) / 1000).toFixed(2)}s`;

  try {
    if (cfg.timeline) {
      const tl = cfg.timeline;
      useEditor.getState().patchProject((p) => {
        p.settings.width = tl.width;
        p.settings.height = tl.height;
        p.settings.defaultFit = tl.defaultFit;
      });
    }
    if (cfg.vpj) {
      const r = await importVideoPadFile(cfg.vpj);
      log.push(`vpj: ${r.clips} clips, ${r.files} files, missing ${r.missing.length}, warnings: ${r.warnings.join("; ") || "none"}`);
      for (const m of useEditor.getState().project.media) await whenSettled(m.id);
      log.push(`imported at ${elapsed()}`);
    }
    if (cfg.project) {
      const pr = await openProjectFile(cfg.project);
      for (const m of pr.media) await whenSettled(m.id);
      log.push(`project ${cfg.project}: ${pr.clips.length} clips, media ${useEditor.getState().project.media.map((m) => `${m.name}=${m.status}`).join(", ")}`);
    }
    const ids = cfg.vpj || cfg.project ? [] : await importFiles(cfg.files);
    const items = await Promise.all(ids.map(whenSettled));
    for (const m of items) {
      log.push(`media ${m?.name}: ${m?.status} kind=${m?.kind} ${m?.width}x${m?.height} dur=${m?.duration.toFixed(2)} optimized=${!!m?.playbackPath} ${m?.error ?? ""}`);
    }
    log.push(`imported at ${elapsed()}`);

    if (cfg.webcodecs) {
      // Stage 9 probe: can each video be decoded frame-accurately, and how fast is a whole keyframe group?
      log.push(`WebCodecs: ${typeof VideoDecoder === "undefined" ? "not available" : "available"}`);
      for (const m of useEditor.getState().project.media.filter((x) => x.kind === "video")) {
        const t0 = performance.now();
        const idx = await videoIndex(m.path);
        const indexMs = performance.now() - t0;
        if (!idx) {
          log.push(`${m.name}: no index`);
          continue;
        }
        const ok = await canDecode(m.path);
        log.push(`${m.name}: ${idx.codecString} ${idx.width}x${idx.height}, ${idx.pts.length} packets, ${idx.keyframes.length} keyframes, index ${indexMs.toFixed(0)} ms, decodable=${ok}`);
        if (!ok) continue;
        for (const k of [0, idx.keyframes[Math.floor(idx.keyframes.length / 2)]]) {
          const next = idx.keyframes.find((x) => x > k) ?? idx.pts.length;
          const t1 = performance.now();
          const packets = await readPackets(m.path, idx, k, next);
          const readMs = performance.now() - t1;
          let frames = 0;
          let firstMs = 0;
          const times: number[] = [];
          const decoder = new VideoDecoder({
            output: (f) => {
              if (!frames) firstMs = performance.now() - t1;
              frames++;
              times.push(f.timestamp / 1e6);
              f.close();
            },
            error: (e) => log.push(`  decode error: ${e.message}`),
          });
          decoder.configure(decoderConfig(idx)!);
          packets.forEach((data, j) =>
            decoder.decode(new EncodedVideoChunk({ type: j === 0 ? "key" : "delta", timestamp: Math.round(idx.pts[k + j] * 1e6), data })),
          );
          await decoder.flush().catch((e) => log.push(`  flush: ${e}`));
          decoder.close();
          const ms = performance.now() - t1;
          const ordered = times.every((x, i) => i === 0 || x >= times[i - 1]);
          log.push(
            `  group at packet ${k}: ${packets.length} packets → ${frames} frames, read ${readMs.toFixed(0)} ms, first frame ${firstMs.toFixed(0)} ms, all ${ms.toFixed(0)} ms (${((frames / ms) * 1000).toFixed(0)} fps), output in time order=${ordered}`,
          );
        }
      }
      // How long a copy of a decoded (GPU) frame takes: full size, small, and to CPU memory.
      for (const m of useEditor.getState().project.media.filter((x) => x.kind === "video").slice(0, 1)) {
        const idx = (await videoIndex(m.path))!;
        const packets = await readPackets(m.path, idx, 0, 40);
        const small = { resizeWidth: Math.round((idx.width * 720) / Math.max(idx.width, idx.height)), resizeHeight: Math.round((idx.height * 720) / Math.max(idx.width, idx.height)) };
        const ms = { full: [] as number[], small: [] as number[], canvas: [] as number[], cpu: [] as number[] };
        let chain = Promise.resolve();
        const dec = new VideoDecoder({
          // Each frame is measured and closed before the next: never more than one held.
          output: (fr) => {
            chain = chain.then(async () => {
              let t0 = performance.now();
              (await createImageBitmap(fr)).close();
              ms.full.push(performance.now() - t0);
              t0 = performance.now();
              (await createImageBitmap(fr, small)).close();
              ms.small.push(performance.now() - t0);
              t0 = performance.now();
              copyFrame(fr).close();
              ms.canvas.push(performance.now() - t0);
              t0 = performance.now();
              const buf = new Uint8Array(fr.allocationSize());
              await fr.copyTo(buf);
              ms.cpu.push(performance.now() - t0);
              fr.close();
            });
          },
          error: () => {},
        });
        dec.configure(decoderConfig(idx)!);
        packets.forEach((data, j) => dec.decode(new EncodedVideoChunk({ type: j === 0 ? "key" : "delta", timestamp: Math.round(idx.pts[j] * 1e6), data })));
        await Promise.race([dec.flush(), new Promise((r) => setTimeout(r, 5000))]);
        await chain;
        dec.close();
        const avg = (a: number[]) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : "-");
        log.push(`copy of a ${idx.width}x${idx.height} frame (${ms.full.length} frames): bitmap full ${avg(ms.full)} ms, bitmap 720 px ${avg(ms.small)} ms, canvas copy ${avg(ms.canvas)} ms, to CPU ${avg(ms.cpu)} ms`);
      }
      // FrameSource: real-time playback from the middle, then random seeks.
      for (const m of useEditor.getState().project.media.filter((x) => x.kind === "video")) {
        if (!(await canDecode(m.path))) continue;
        const idx = (await videoIndex(m.path))!;
        const src = new FrameSource(m.path, idx);
        const fps = idx.pts.length / Math.max(0.001, m.duration);
        // Starts where 4 s of playback still fit in the file.
        const start = Math.max(0, Math.min(m.duration / 2, m.duration - 4.2));
        src.want(start, 0.5);
        await new Promise((r) => setTimeout(r, 600));
        let frames = 0;
        let misses = 0;
        let off = 0;
        const t0 = performance.now();
        await new Promise<void>((done) => {
          const tick = () => {
            const t = start + (performance.now() - t0) / 1000;
            src.want(t, 0.5);
            const f = src.frameAt(t);
            frames++;
            if (!(f instanceof VideoFrame)) misses++;
            else off = Math.max(off, t - f.timestamp / 1e6);
            if (performance.now() - t0 < 4000) requestAnimationFrame(tick);
            else done();
          };
          requestAnimationFrame(tick);
        });
        log.push(`${m.name}: 4 s real-time playback from ${start.toFixed(1)} s: ${frames} draws, ${misses} without a frame, shown frame at most ${(off * 1000).toFixed(1)} ms old (frame = ${(1000 / fps).toFixed(1)} ms)`);
        const seekMs: number[] = [];
        let wrong = 0;
        for (let i = 0; i < 10; i++) {
          const t = ((i * 0.37 + 0.05) % 1) * (m.duration - 0.5);
          const s0 = performance.now();
          src.want(t, 0.1);
          const at = (x: VideoFrame | ImageBitmap | null) => (!x ? NaN : x instanceof VideoFrame ? x.timestamp / 1e6 : src.copyStamp(x) / 1e6);
          const right = (x: VideoFrame | ImageBitmap | null) => !!x && Math.abs(t - at(x)) <= 1.5 / fps && at(x) <= t + 1e-3;
          let f: VideoFrame | ImageBitmap | null = null;
          while (!right((f = src.frameAt(t))) && performance.now() - s0 < 5000) await new Promise((r) => setTimeout(r, 4));
          seekMs.push(performance.now() - s0);
          if (!right(f)) wrong++;
        }
        seekMs.sort((a, b) => a - b);
        log.push(`  10 seeks: median ${seekMs[5].toFixed(0)} ms, worst ${seekMs[9].toFixed(0)} ms, wrong frame ${wrong}, failed=${src.failed}`);

        // Paused: stepping back frame by frame from the middle.
        const mid = idx.pts[idx.pts.length >> 1];
        src.want(mid, 0.05, 6);
        for (const w0 = performance.now(); !src.frameAt(mid) && performance.now() - w0 < 3000; ) await new Promise((r) => setTimeout(r, 4));
        await new Promise((r) => setTimeout(r, 300));
        const stepMs: number[] = [];
        for (let k = 1; k <= 8; k++) {
          const t = mid - k / fps;
          const s0 = performance.now();
          src.want(t, 0.05, 6);
          const stamp = (x: VideoFrame | ImageBitmap | null) => (!x ? NaN : x instanceof VideoFrame ? x.timestamp / 1e6 : src.copyStamp(x) / 1e6);
          while (!(Math.abs(t - stamp(src.frameAt(t))) <= 1.5e-3) && performance.now() - s0 < 3000) await new Promise((r) => setTimeout(r, 1));
          stepMs.push(performance.now() - s0);
          if (performance.now() - s0 > 2900) log.push(`  stuck stepping to ${(t * 1000).toFixed(1)} ms (keyframes near: ${idx.keyframes.map((k) => (idx.pts[k] * 1000).toFixed(0)).filter((x) => Math.abs(+x - t * 1000) < 600).join(",")}): ${src.debug()}`);
        }
        log.push(`  step back 8 frames: ${stepMs.map((x) => x.toFixed(0)).join(" / ")} ms`);

        // Reverse playback at 1x for 3 s.
        const rs = Math.min(m.duration - 0.1, mid + 3);
        src.wantReverse(rs, 1);
        await new Promise((r) => setTimeout(r, 800));
        let rDraws = 0;
        let rMiss = 0;
        let rOld = 0;
        const r0 = performance.now();
        await new Promise<void>((done) => {
          const tick = () => {
            const t = rs - (performance.now() - r0) / 1000;
            src.wantReverse(t, 1);
            const bmp = src.reverseFrameAt(t);
            rDraws++;
            if (!bmp) rMiss++;
            else rOld = Math.max(rOld, t - src.copyStamp(bmp) / 1e6);
            if (performance.now() - r0 < 3000) requestAnimationFrame(tick);
            else done();
          };
          requestAnimationFrame(tick);
        });
        log.push(`  reverse 1x for 3 s: ${rDraws} draws, ${rMiss} without a frame, shown frame at most ${(rOld * 1000).toFixed(0)} ms from the playhead`);
        src.close();
      }
      await backend.selftestReport(log.join("\n"));
      return;
    }

    const st = useEditor.getState();
    if (!cfg.vpj && !cfg.project) st.edit((d) => {
      const [v1, v2] = tracksOf(d, "video");
      const a2 = tracksOf(d, "audio")[1];
      let t = 0;
      let pipDone = false;
      for (const m of items) {
        if (!m || m.status !== "ready") continue;
        if (m.kind === "audio") {
          insertMedia(d, m, a2.id, 0);
          continue;
        }
        insertMedia(d, m, v1.id, t);
        t += m.kind === "image" ? 5 : m.duration;
        if (!pipDone && m.kind === "video") {
          // Picture-in-picture exercises layering and transforms.
          const [pip] = insertMedia(d, m, v2.id, 0.5);
          const c = findClip(d, pip);
          if (c) {
            c.out = Math.min(c.out, 3);
            c.transform = { x: d.settings.width * 0.3, y: -d.settings.height * 0.3, scale: 0.35, rotation: 5, opacity: 0.9 };
          }
          pipDone = true;
        }
      }
    });
    if (cfg.animate) {
      st.edit((d) => {
        const [v1, v2] = tracksOf(d, "video");
        const onTrack = (id: string) => d.clips.filter((c) => c.trackId === id).sort((a, b) => a.start - b.start);
        const first = onTrack(v1.id)[0];
        if (first) first.fadeIn = 1;
        const still = d.clips.find((c) => findMedia(d, c.mediaId)?.kind === "image");
        if (still) {
          still.transform.fit = "fill";
          still.kenBurns = { from: { scale: 1, x: 0, y: 0 }, to: { scale: 1.5, x: 0.1, y: 0 }, ease: "linear" };
          still.fadeOut = 1;
        }
        const pip = onTrack(v2.id)[0];
        if (pip) pip.intro = { kind: "slideLeft", duration: 1 };
        const music = d.clips.find((c) => findMedia(d, c.mediaId)?.kind === "audio");
        if (music) {
          music.fadeIn = 2;
          music.keyframes = { volume: [{ t: 4, v: 1, ease: "linear" }, { t: 6, v: 0.25, ease: "linear" }] };
        }
      });
    }
    if (cfg.transitions?.length) {
      st.edit((d) => {
        const v1 = tracksOf(d, "video")[0];
        const onV1 = d.clips.filter((c) => c.trackId === v1.id).sort((a, b) => a.start - b.start);
        onV1.slice(0, -1).forEach((c, i) => {
          const kind = cfg.transitions![i % cfg.transitions!.length] as TransitionKind;
          setTransition(d, c.id, { kind, duration: 1 });
        });
      });
    }
    if (cfg.titles?.length) {
      st.edit((d) => {
        const top = addTrack(d, "video");
        cfg.titles!.forEach((name, i) => insertTitle(d, name as TitleTemplate, top.id, i * 5.5));
      });
    }
    if (cfg.shapes?.length) {
      // Each shape on its own track, all from 0 s, spread over the frame.
      st.edit((d) => {
        cfg.shapes!.forEach((name, i) => {
          const tr = addTrack(d, "video");
          const id = insertShape(d, name as ShapePreset, name, tr.id, 0);
          const c = d.clips.find((x) => x.id === id);
          if (c) {
            c.transform.x = ((i % 3) - 1) * d.settings.width * 0.3;
            c.transform.y = (Math.floor(i / 3) - 1) * d.settings.height * 0.28;
          }
        });
      });
    }
    if (cfg.notes) {
      const p0 = useEditor.getState().project;
      const music = p0.clips.find((c) => findMedia(p0, c.mediaId)?.kind === "audio");
      const firstVideo = p0.clips.find((c) => findMedia(p0, c.mediaId)?.kind === "video");
      st.edit((d) => {
        if (music) {
          const m = findClip(d, music.id)!;
          m.name = "o cyrklu";
          m.color = "green";
          addNote(d, "clip", m.id, { ...newNote(1.5, "tu kreśli okrąg", "yellow"), text: "zbliżenie na ostrze" });
          addNote(d, "clip", m.id, newNote(5, "brawa", "pink", 1.5));
        }
        if (firstVideo) {
          const v = findClip(d, firstVideo.id)!;
          v.color = "blue";
          addNote(d, "clip", v.id, newNote(2.2, "wejście lektora", "orange"));
        }
      });
      st.patchProject((d) => {
        addNote(d, "timeline", "", newNote(6.5, "Rozdział 2", "purple"));
        const sound = d.media.find((m) => m.kind === "audio");
        if (sound) {
          sound.description = "Dźwięk cyrkla na papierze, nagrany z bliska";
          sound.tags = ["efekt", "cyrkiel"];
          sound.color = "green";
          addNote(d, "media", sound.id, newNote(7, "skrzypnięcie", "red"));
        }
      });
      st.setNotesVisible(true);
    }
    if (cfg.grades) {
      const lutPath = cfg.grades.lut;
      st.edit((d) => {
        const v1 = tracksOf(d, "video")[0];
        const onV1 = d.clips.filter((c) => c.trackId === v1.id).sort((a, b) => a.start - b.start);
        const videos = onV1.filter((c) => findMedia(d, c.mediaId)?.kind === "video");
        if (videos[0]) videos[0].grade = { ...neutralGrade(), saturation: 0 };
        if (videos[1]) videos[1].grade = { ...neutralGrade(), exposure: -1 };
        const still = onV1.find((c) => findMedia(d, c.mediaId)?.kind === "image");
        if (still && lutPath) still.grade = { ...neutralGrade(), lut: { path: lutPath, name: "invert", intensity: 1 } };
      });
    }
    if (cfg.looks) {
      const looks = cfg.looks;
      st.edit((d) => {
        const v1 = tracksOf(d, "video")[0];
        const onV1 = d.clips.filter((c) => c.trackId === v1.id).sort((a, b) => a.start - b.start);
        const first = onV1[0];
        if (first) {
          // Black & white fading to colour across the clip.
          first.grade = { ...neutralGrade(), lut: { path: lookPath("bw"), name: "bw", intensity: 1 } };
          const len = first.out - first.in;
          first.keyframes = { lut: [{ t: first.in, v: 1, ease: "linear" }, { t: first.in + len, v: 0, ease: "linear" }] };
        }
        const still = onV1.find((c) => findMedia(d, c.mediaId)?.kind === "image");
        if (still && looks.still) still.grade = { ...neutralGrade(), lut: { path: lookPath(looks.still as LookId), name: looks.still, intensity: 1 } };
      });
    }
    if (cfg.looks?.transitionAt !== undefined) {
      const p0 = useEditor.getState().project;
      const v1 = tracksOf(p0, "video")[0];
      const target = p0.clips.find((c) => c.trackId === v1.id && c.start < cfg.looks!.transitionAt! && clipEnd(c) > cfg.looks!.transitionAt!);
      if (target) {
        const right = cmdLookTransition(target.id, cfg.looks.transitionAt);
        if (right) st.edit((d) => void (findClip(d, right)!.grade = { ...neutralGrade(), lut: { path: lookPath("sepia"), name: "sepia", intensity: 1 } }));
      }
    }
    if (cfg.mix) {
      const mix = cfg.mix;
      st.edit((d) => {
        const [a1, a2] = tracksOf(d, "audio");
        if (mix.a1Pan !== undefined) a1.pan = mix.a1Pan;
        if (mix.a2HighPass) a2.eq = { ...defaultEq(), highPass: { on: true, freq: mix.a2HighPass } };
      });
      if (mix.master !== undefined) st.patchProject((d) => void (d.masterVolume = mix.master));
    }
    if (cfg.poolTab) localStorage.setItem("videoedit.poolTab", cfg.poolTab);
    if (cfg.roundtrip) {
      const before = serializeProject(useEditor.getState().project);
      await saveProjectFile(cfg.roundtrip);
      log.push(`saved ${before.length} bytes, dirty after save: ${useEditor.getState().dirty}`);
      useEditor.getState().loadProject(newProject(), null);
      await openProjectFile(cfg.roundtrip);
      const after = serializeProject(useEditor.getState().project);
      log.push(`reopened: identical=${after === before}`);
      if (after !== before) {
        const a = before.split("\n");
        const b = after.split("\n");
        const i = a.findIndex((line, k) => line !== b[k]);
        log.push(`first difference at line ${i}: ${a[i]} | ${b[i]}`);
      }
      await new Promise((r) => setTimeout(r, 3000));
      const settled = serializeProject(useEditor.getState().project);
      log.push(`after media re-check: identical=${settled === before}`);
    }
    const project = useEditor.getState().project;
    log.push(`timeline: ${project.clips.length} clips`);

    if (cfg.deliverRender) {
      // The real thing: the Deliver page's own Render button, writing to `output`.
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      useEditor.getState().setPage("deliver");
      await sleep(2500);
      const type = (el: HTMLInputElement, v: string) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      };
      type(document.querySelector<HTMLInputElement>(".input-suffix input")!, cfg.output.replace(/^.*\//, "").replace(/\.mp4$/, ""));
      type(document.querySelector<HTMLInputElement>(".input-button input")!, cfg.output.replace(/\/[^/]*$/, ""));
      await sleep(500);
      const btn = document.querySelector<HTMLButtonElement>(".render-buttons .btn.primary")!;
      log.push(`render button: disabled=${btn.disabled}, file "${document.querySelector<HTMLInputElement>(".input-suffix input")!.value}" in "${document.querySelector<HTMLInputElement>(".input-button input")!.value}"`);
      btn.click();
      const t0 = performance.now();
      while (!document.querySelector(".render-result.success, .render-result.error") && performance.now() - t0 < 15 * 60000) await sleep(500);
      log.push(`deliver render: ${document.querySelector(".render-result.success, .render-result.error")?.textContent ?? "timed out"} after ${((performance.now() - t0) / 1000).toFixed(1)}s`);
      log.push(`decoder stall during export: ${frameStats.lastStall || "none"}; decoded again: ${frameStats.redecoded}`);
      await backend.selftestReport(log.join("\n"));
      return;
    }
    if (cfg.uiOnly) {
      // Leave the window open in a representative state for screenshots.
      const ui = useEditor.getState();
      // Prefer an animated still so the inspector shows motion settings.
      const still = project.clips.find((c) => c.text?.spans) ?? project.clips.find((c) => c.text) ?? project.clips.find((c) => c.kenBurns) ?? project.clips[project.clips.length - 1];
      ui.setSelection([still?.id].filter(Boolean));
      const sound = cfg.notes ? project.media.find((m) => m.kind === "audio") : undefined;
      ui.selectMedia(sound?.id ?? project.media[0]?.id ?? null);
      ui.setPlayhead(still?.text || still?.kenBurns ? still.start + 2 : 1.5);
      if (cfg.deliver) {
        localStorage.setItem("videoedit.deliver", JSON.stringify(cfg.deliver));
        const d = cfg.deliver as { width: number; height: number; reframe: OutputFormat["reframe"]; offset: number };
        ui.setOutputFormat({ width: d.width, height: d.height, reframe: d.reframe, offset: d.offset });
      }
      if (cfg.viewOutput) ui.setViewOutput(true);
      if (cfg.playheadAt !== undefined) {
        const at = cfg.playheadAt;
        ui.setPlayhead(at);
        ui.setSelection(project.clips.filter((c) => c.start <= at && clipEnd(c) > at).map((c) => c.id));
        for (const c of project.clips.filter((c) => c.start <= at + 1 && clipEnd(c) > at - 1)) {
          const m = findMedia(project, c.mediaId);
          log.push(`at ${at}: ${c.name} start=${c.start.toFixed(3)} in=${c.in.toFixed(3)} out=${c.out.toFixed(3)} media=${m?.name} kind=${m?.kind} status=${m?.status} audio=${m?.hasAudio} dur=${m?.duration?.toFixed(2)} ${m?.error ?? ""}`);
        }
        console.log(log.join("\n"));
      }
      if (cfg.showRecent) setTimeout(showRecentMenu, 1500);
      if (cfg.record) {
        const r = cfg.record;
        const phase = (p: string) => new Promise<void>((ok) => {
          const check = () => (useRecorder.getState().phase === p ? ok() : void setTimeout(check, 50));
          check();
        });
        // Only for this run: the user's own settings stay as saved.
        useRecorder.setState((s) => ({ settings: { ...s.settings, device: r.device ?? "", denoise: r.denoise ?? false, countIn: r.countIn ?? 1, syncMs: 0, playSound: true } }));
        await new Promise((ok) => setTimeout(ok, 1500));
        ui.setPlayhead(r.at);
        void toggleRecording();
        await phase("recording");
        await new Promise((ok) => setTimeout(ok, r.seconds * 1000));
        void toggleRecording();
        await phase("idle");
        const end = useEditor.getState();
        const clip = end.project.clips.find((c) => end.selection.includes(c.id));
        const media = clip && findMedia(end.project, clip.mediaId);
        const c = sharedAudioContext();
        log.push(`record: ${JSON.stringify({ path: media?.path, status: media?.status, duration: media?.duration, in: clip?.in, out: clip?.out, start: clip?.start, track: end.project.tracks.find((x) => x.id === clip?.trackId)?.name })}`);
        log.push(`audio: ${c.state} base=${c.baseLatency} output=${c.outputLatency} toasts=${JSON.stringify(end.toasts.map((x) => x.text))}`);
        await backend.selftestReport(`RESULT: ${clip ? "OK" : "FAILED"}\n${log.join("\n")}`);
        return;
      }
      if (cfg.playFor) {
        // Measured silently.
        useEditor.getState().patchProject((p) => void (p.masterVolume = 0));
        await new Promise((r) => setTimeout(r, 1000));
        const t0 = useEditor.getState().playhead;
        const wall = performance.now();
        player.play();
        for (let i = 0; i < cfg.playFor! * 4; i++) {
          await new Promise((r) => setTimeout(r, 250));
          const st = useEditor.getState();
          log.push(`play +${(i + 1) * 250} ms: playhead ${st.playhead.toFixed(3)} playing=${st.playing} audio=${sharedAudioContext().state}\n  ${player.debugFrames()}`);
        }
        const advanced = useEditor.getState().playhead - t0;
        if (cfg.seekBack) {
          log.push(`before jump: playhead ${useEditor.getState().playhead.toFixed(3)}\n  ${player.debugFrames()}`);
          useEditor.getState().setPlayhead(useEditor.getState().playhead - cfg.seekBack);
          for (let i = 0; i < 16; i++) {
            await new Promise((r) => setTimeout(r, i < 6 ? 50 : 350));
            const st = useEditor.getState();
            log.push(`+${i < 6 ? (i + 1) * 50 : 300 + (i - 5) * 350} ms: playhead ${st.playhead.toFixed(3)} playing=${st.playing} audio=${sharedAudioContext().state}\n  ${player.debugFrames()}`);
          }
        }
        player.pause();
        const s = player.audioStats;
        const v = player.videoStats;
        log.push(`preview video: ${v.frames} frames, ${v.layers} video layers, ${v.missing} missing, ${v.late} more than a frame off (max ${v.maxDriftMs.toFixed(0)} ms), ${v.seeks} seeks, mean offset ${(v.sumOffMs / Math.max(1, v.measured)).toFixed(1)} ms, |offset| <8/<17/<33/<50/more ms: ${v.hist.join("/")}, decoder start-up ${v.startupMs.toFixed(0)} ms`);
        log.push(`played ${advanced.toFixed(3)}s of timeline in ${((performance.now() - wall) / 1000).toFixed(3)}s wall`);
        log.push(`preview audio: ${s.pieces} pieces queued, ${s.late} late (max ${s.maxLateMs.toFixed(1)} ms), context ${sharedAudioContext().state}`);
        for (const vm of project.media.filter((m) => m.kind === "video").slice(0, 3)) {
          const late = <T,>(pr: Promise<T>) => Promise.race([pr.then((v) => v as T | string, (e) => `ERR ${e}`), new Promise<string>((r) => setTimeout(() => r("PENDING after 3 s"), 3000))]);
          const vp = vm.playbackPath ?? vm.path;
          const idx = await late(videoIndex(vp));
          const dc = idx && typeof idx !== "string" ? decoderConfig(idx) : null;
          const sup = dc ? await late(VideoDecoder.isConfigSupported(dc).then((r) => String(r.supported))) : "no config";
          log.push(`decodability of ${vm.name}: VideoDecoder=${typeof VideoDecoder} index=${typeof idx === "string" ? idx : idx ? `${idx.pts.length} packets ${idx.codecString}` : idx} supported=${sup} canDecode=${await late(canDecode(vp))}`);
        }
        const first = project.media.find((m) => m.hasAudio);
        if (first) {
          const t1 = performance.now();
          const bytes = await backend.audioChunk(first.path, 0, 5).catch((e) => String(e));
          log.push(`audio chunk of ${first.name}: ${typeof bytes === "string" ? bytes : `${bytes.byteLength} bytes`} in ${(performance.now() - t1).toFixed(0)} ms`);
        }
        await backend.selftestReport(log.join("\n"));
      }
      // Remount the pool so it picks up the requested tab.
      if (cfg.inspectorTab) localStorage.setItem("videoedit.inspectorTab", cfg.inspectorTab);
      if (cfg.poolTab || cfg.inspectorTab) {
        ui.setPage("deliver");
        await new Promise((r) => setTimeout(r, 50));
      }
      ui.setPage(cfg.uiOnly);
      window.dispatchEvent(new Event("videoedit:fit-timeline"));
      if (cfg.play) {
        ui.setPlayhead(0);
        setTimeout(() => player.play(), 1500);
      }
      return;
    }

    const probe = new Compositor(renderCanvas(64, 64));
    probe.precompile();
    probe.dispose();
    log.push("shaders: all transitions compiled");

    const encoders = await backend.detectEncoders();
    const encoder = cfg.encoder && encoders.includes(cfg.encoder) ? cfg.encoder : encoders[0];
    log.push(`encoders: ${encoders.join(", ")}; using ${encoder}`);

    if (cfg.queue?.length) {
      const q = useRenderQueue.getState();
      for (const j of cfg.queue) {
        q.add(j.label, {
          output: cfg.output.replace(/\.mp4$/i, `_${j.suffix}.mp4`),
          encoder,
          quality: "high",
          audioBitrate: 192,
          format: { width: j.width, height: j.height, reframe: "blur", offset: 0 },
          channels: j.channels,
        });
      }
      const started = performance.now();
      await runQueue();
      log.push(`queue finished in ${((performance.now() - started) / 1000).toFixed(1)}s`);
      for (const job of useRenderQueue.getState().jobs) {
        log.push(`job ${job.label}: ${job.status} ${job.error ?? ""}`);
        if (job.status === "done") {
          const info = await backend.probe(job.settings.output);
          log.push(`  -> ${job.settings.output} ${info.width}x${info.height} dur=${info.duration.toFixed(2)} a=${info.audioCodec}`);
        }
      }
      log.push(useRenderQueue.getState().jobs.every((j) => j.status === "done") ? "RESULT: OK" : "RESULT: FAILED queue");
      log.push(`total ${elapsed()}`);
      await backend.selftestReport(log.join("\n"));
      return;
    }

    // Preview playback started this long (ms) into the export, as a user might.
    if (cfg.playDuring) setTimeout(() => player.play(), cfg.playDuring);
    // The paused preview redrawn all through the export (as while it waits for a picture).
    if (cfg.redrawDuring) setInterval(() => player.requestRender(), 5);
    let last: ExportProgress | null = null;
    const renderStart = performance.now();
    const out = await exportProject(project, { output: cfg.output, encoder, quality: cfg.quality ?? "high", audioBitrate: 192, range: cfg.range, format: cfg.format, legacyVideo: cfg.legacyVideo, legacyReadback: cfg.legacyReadback, loudness: cfg.loudness, slowStart: cfg.slowStart, restartAt: cfg.restartAt }, { cancelled: false }, (p) => {
      last = p;
    });
    const renderSecs = (performance.now() - renderStart) / 1000;
    const frames = (last as ExportProgress | null)?.frame ?? 0;
    log.push(`exported ${frames} frames in ${renderSecs.toFixed(2)}s (${(frames / renderSecs).toFixed(1)} fps) -> ${out}`);
    log.push(`decoded frames dropped by the buffer cap: ${frameStats.droppedByCap}, decoded again: ${frameStats.redecoded}`);
    log.push(`decoder stall during export: ${frameStats.lastStall || "none"}`);
    const tm = (last as ExportProgress | null)?.timings;
    if (tm && frames) {
      const per = (v: number) => (v / frames).toFixed(1);
      log.push(`ms/frame: decode ${per(tm.decode)}, draw ${per(tm.draw)}, readback ${per(tm.readback)}, send ${per(tm.send)}`);
    }

    const info = await backend.probe(out);
    log.push(`output: ${info.width}x${info.height} ${info.fps.toFixed(3)}fps dur=${info.duration.toFixed(3)} v=${info.videoCodec} a=${info.audioCodec} size=${info.size}`);
    for (const t of cfg.sampleAt ?? [0.2, 1.0, Math.max(0, info.duration - 0.5)]) {
      log.push(`frame ${t.toFixed(1)}s: ${await backend.thumbnail(out, t)}`);
    }
    log.push("RESULT: OK");
  } catch (e) {
    if (frameStats.lastStall) log.push(`decoder stall: ${frameStats.lastStall}`);
    log.push(`RESULT: FAILED ${e instanceof Error ? `${e.message}\n${e.stack}` : String(e)}`);
  }
  log.push(`total ${elapsed()}`);
  await backend.selftestReport(log.join("\n"));
}
