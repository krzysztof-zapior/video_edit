// Import of VideoPad projects (.vpj, format version 11): a text file of
// URL-encoded key=value records in sections (library clips, tracks, timeline
// clips, transitions, effect chains, output settings). Times are milliseconds.
import { uid } from "edit-shared/id";
import { styleRange } from "edit-shared/model/textSpans";
import { BASE_TEXT } from "../model/titles";
import type { Clip, TextStyle, Track } from "edit-shared/model/project";

export type Fields = Record<string, string>;

export interface VpjFile {
  version: number;
  library: Fields[];
  tracks: Fields[];
  trackClips: Fields[];
  transitions: Fields[];
  effects: Fields[];
  output: Fields;
}

/** Splits `a=1&b=2` into decoded fields. */
export function parseRecord(line: string): Fields {
  const out: Fields = {};
  for (const part of line.split("&")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const key = part.slice(0, i);
    try {
      out[key] = decodeURIComponent(part.slice(i + 1).replace(/\+/g, " "));
    } catch {
      out[key] = part.slice(i + 1);
    }
  }
  return out;
}

/** Reads the sections of a .vpj file. */
export function parseVpj(text: string): VpjFile {
  const lines = text.split(/\r?\n/);
  const file: VpjFile = { version: 0, library: [], tracks: [], trackClips: [], transitions: [], effects: [], output: {} };
  let i = 0;
  const header = (name: string) => {
    const f = parseRecord(lines[i] ?? "");
    return name in f ? Number(f[name]) : null;
  };
  /** Takes `count` record lines after a section header. */
  const take = (count: number) => {
    const out = lines.slice(i + 1, i + 1 + count).map(parseRecord);
    i += count;
    return out;
  };
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("version=")) file.version = Number(line.slice(8));
    else if (line.startsWith("folders=")) take(header("folders") ?? 0);
    else if (line.startsWith("clips=")) file.library = take(header("clips") ?? 0);
    else if (line.startsWith("tracks=")) file.tracks = take(header("tracks") ?? 0);
    else if (line.startsWith("trackclips=")) file.trackClips = take(header("trackclips") ?? 0);
    else if (line.startsWith("subtitleclips=")) take(header("subtitleclips") ?? 0);
    else if (line.startsWith("subtitletracks=")) take(header("subtitletracks") ?? 0);
    else if (line.startsWith("transitions=")) file.transitions = take(header("transitions") ?? 0);
    else if (line.startsWith("effectchains=")) file.effects = take(header("effectchains") ?? 0);
    else if (line.startsWith("EditOutput_") || line.includes("&EditOutput_")) Object.assign(file.output, parseRecord(line));
  }
  if (!file.version) throw new Error("Not a VideoPad project (no version line).");
  return file;
}

// ---------- RTF (VideoPad text clips) ----------

export interface RtfRun {
  text: string;
  bold: boolean;
  italic: boolean;
  /** Half-points, as RTF \fs. */
  size: number;
  color: string;
  font: string;
}

/** Windows COLORREF (0x00BBGGRR) to #rrggbb. */
export function colorRef(n: number): string {
  const r = n & 255;
  const g = (n >> 8) & 255;
  const b = (n >> 16) & 255;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Minimal RTF reader for VideoPad captions: text, \par, \uN and \'hh characters,
 * and the bold/italic/size/colour/font of each run.
 */
export function parseRtf(rtf: string): RtfRun[] {
  const fonts: Record<number, string> = {};
  const colors: string[] = [];
  const runs: RtfRun[] = [];
  const decoder = new TextDecoder("windows-1250");
  type State = { bold: boolean; italic: boolean; size: number; color: number; font: number; skip: string | null; uc: number };
  let state: State = { bold: false, italic: false, size: 24, color: 0, font: 0, skip: null, uc: 1 };
  const stack: State[] = [];
  let pendingSkip = 0;
  let fontName = "";
  let colorParts: number[] = [];

  const emit = (text: string) => {
    if (state.skip === "fonttbl") {
      fontName += text;
      if (fontName.includes(";")) {
        fonts[state.font] = fontName.replace(/;.*$/, "").trim();
        fontName = "";
      }
      return;
    }
    if (state.skip === "colortbl") {
      if (text.includes(";")) {
        for (let k = 0; k < (text.match(/;/g) ?? []).length; k++) {
          const [r = 0, g = 0, b = 0] = colorParts;
          colors.push(`#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`);
          colorParts = [];
        }
      }
      return;
    }
    if (state.skip) return;
    if (pendingSkip > 0) {
      const n = Math.min(pendingSkip, text.length);
      pendingSkip -= n;
      text = text.slice(n);
      if (!text) return;
    }
    const last = runs[runs.length - 1];
    const style = { bold: state.bold, italic: state.italic, size: state.size, color: colors[state.color] ?? "#ffffff", font: fonts[state.font] ?? "Arial" };
    if (last && last.bold === style.bold && last.italic === style.italic && last.size === style.size && last.color === style.color && last.font === style.font) last.text += text;
    else runs.push({ text, ...style });
  };

  let i = 0;
  while (i < rtf.length) {
    const ch = rtf[i];
    if (ch === "{") {
      stack.push({ ...state });
      i++;
      continue;
    }
    if (ch === "}") {
      state = stack.pop() ?? state;
      i++;
      continue;
    }
    if (ch === "\\") {
      const next = rtf[i + 1];
      if (next === "'") {
        const byte = parseInt(rtf.slice(i + 2, i + 4), 16);
        emit(decoder.decode(new Uint8Array([byte])));
        i += 4;
        continue;
      }
      if (next === "\\" || next === "{" || next === "}") {
        emit(next);
        i += 2;
        continue;
      }
      const m = /^\\([a-z]+)(-?\d+)? ?/.exec(rtf.slice(i));
      if (!m) {
        i += 2;
        continue;
      }
      const [all, word, arg] = m;
      const n = arg === undefined ? undefined : Number(arg);
      i += all.length;
      switch (word) {
        case "fonttbl":
        case "colortbl":
          state.skip = word;
          break;
        case "stylesheet":
        case "info":
        case "pict":
          state.skip = "ignore";
          break;
        case "par":
        case "line":
          emit("\n");
          break;
        case "tab":
          emit("\t");
          break;
        case "b":
          state.bold = n !== 0;
          break;
        case "i":
          state.italic = n !== 0;
          break;
        case "fs":
          state.size = n ?? 24;
          break;
        case "cf":
          state.color = n ?? 0;
          break;
        case "f":
          state.font = n ?? 0;
          break;
        case "uc":
          state.uc = n ?? 1;
          break;
        case "u": {
          const code = (n ?? 0) < 0 ? (n ?? 0) + 65536 : (n ?? 0);
          emit(String.fromCharCode(code));
          pendingSkip = state.uc;
          break;
        }
        case "red":
          colorParts[0] = n ?? 0;
          break;
        case "green":
          colorParts[1] = n ?? 0;
          break;
        case "blue":
          colorParts[2] = n ?? 0;
          break;
      }
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      i++;
      continue;
    }
    // \uN may be followed by a substitute character that must be skipped.
    emit(ch);
    i++;
  }
  return runs;
}

// ---------- mapping to a VideoEdit project ----------

export interface VpjPlan {
  settings: { width: number; height: number; fps: number };
  /** VideoPad's "resize output" was off: the real size is that of the footage, not `settings`. */
  sizeFromMedia: boolean;
  /** Files to import, keyed by VideoPad library id. */
  files: Map<string, { path: string; kind: "video" | "audio" | "image" }>;
  tracks: Track[];
  /** Clips with `mediaId` set to the VideoPad library id of their file (or "" for titles). */
  clips: Clip[];
  warnings: string[];
}

const ms = (v: string | undefined) => Number(v ?? 0) / 1000;

/** The dominant value of a property across text runs, weighted by length. */
function dominant<T>(runs: RtfRun[], pick: (r: RtfRun) => T): T {
  const weight = new Map<T, number>();
  for (const r of runs) weight.set(pick(r), (weight.get(pick(r)) ?? 0) + r.text.replace(/\s/g, "").length);
  return [...weight.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** Turns a VideoPad text library clip into a title style placed like VideoPad places it. */
export function textStyle(lib: Fields, frame: { width: number; height: number }): { style: TextStyle; y: number; mixed: boolean } {
  const runs = parseRtf(lib.richtext ?? "");
  const full = runs.map((r) => r.text).join("");
  const lead = full.length - full.replace(/^\n+/, "").length;
  const content = full.replace(/\s+$/, "").replace(/^\n+/, "") || lib.name || "Text";
  const visible = runs.filter((r) => r.text.trim());
  const pick = visible.length ? visible : [{ text: content, bold: false, italic: false, size: 24, color: "#ffffff", font: "Arial" }];
  // Relative size of every character, for the height of the text block.
  const mainSize = dominant(pick, (r) => r.size);
  const scales = runs.flatMap((r) => Array.from(r.text, () => r.size / mainSize)).slice(lead, lead + content.length);
  let at = 0;
  const lines = content.split("\n").map((l) => {
    const sc = scales.slice(at, at + l.length);
    at += l.length + 1;
    return { width: sc.reduce((a, b) => a + b, 0), height: Math.max(1, ...sc) };
  });
  const longest = Math.max(...lines.map((l) => l.width), 1);
  const tall = lines.reduce((a, l) => a + l.height, 0);
  // Sized to fill the frame comfortably (90 % wide, 80 % tall at most) rather than VideoPad's small point sizes.
  const size = Math.round(Math.min((frame.height * 0.8) / (tall * 1.15), (frame.width * 0.9) / (longest * 0.55), frame.height * 0.12));
  const mixed = new Set(pick.map((r) => `${r.color}|${r.bold}|${r.italic}|${r.font}|${r.size}`)).size > 1;
  const align = lib.halign === "0" ? "left" : lib.halign === "2" ? "right" : "center";
  const style: TextStyle = {
    ...structuredClone(BASE_TEXT),
    content,
    font: dominant(pick, (r) => r.font),
    size,
    weight: dominant(pick, (r) => r.bold) ? 700 : 400,
    italic: dominant(pick, (r) => r.italic),
    color: dominant(pick, (r) => r.color),
    align,
    lineHeight: 1.15,
    stroke: lib.useborder === "1" ? { color: colorRef(Number(lib.bordercolor ?? 0)), width: Math.max(1, (size * 0.06 * Number(lib.outlinescale ?? 31)) / 31) } : null,
    shadow: lib.shadow === "1" ? { color: colorRef(Number(lib.shadowcolor ?? 0)), blur: size * 0.15, x: size * 0.05, y: size * 0.05 } : null,
    background:
      // Opacity 0 is VideoPad's way of switching the box off.
      lib.usebackground === "1" && Number(lib.backgroundopacity ?? 255) > 0
        ? {
            color: (() => {
              const hex = colorRef(Number(lib.backgroundcolor ?? 0));
              const a = Number(lib.backgroundopacity ?? 255) / 255;
              const n = parseInt(hex.slice(1), 16);
              return a >= 1 ? hex : `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
            })(),
            padding: Math.round(size * 0.35),
            radius: 0,
          }
        : null,
    animIn: "none",
    animOut: "none",
  };
  if (mixed) {
    // Text+: each run that differs from the main style keeps its own look.
    at = -lead;
    for (const r of runs) {
      const from = Math.max(0, at);
      const to = Math.min(content.length, at + r.text.length);
      at += r.text.length;
      if (to <= from) continue;
      style.spans = styleRange(style, from, to, {
        color: r.color !== style.color ? r.color : undefined,
        weight: r.bold !== style.weight >= 700 ? (r.bold ? 700 : 400) : undefined,
        italic: r.italic !== style.italic ? r.italic : undefined,
        font: r.font !== style.font ? r.font : undefined,
        scale: r.size !== mainSize ? r.size / mainSize : undefined,
      });
    }
    style.rich = true;
  }
  // Top and bottom captions sit inside the title-safe area (5 % from the edge); the rest is centred.
  const blockH = tall * size * style.lineHeight + 2 * (style.background?.padding ?? 0);
  const edge = Math.max(0, frame.height / 2 - blockH / 2 - frame.height * 0.05);
  const y = lib.valign === "0" ? -edge : lib.valign === "2" ? edge : 0;
  return { style, y: y + Number(lib.offsety ?? 0), mixed };
}

/** Names of VideoPad clip effects that are not carried over, by effect type. */
const EFFECT_NAMES: Record<string, string> = {
  "1": "black and white",
  "6": "brightness/contrast",
  "17": "crop",
  "35": "shift",
  "80": "flip",
};

/** Value of one parameter in an effect's data (`name=value%3D1.5%26…`). */
function effectValue(data: Fields, name: string): number | null {
  const raw = data[name];
  if (raw === undefined) return null;
  const v = Number(parseRecord(raw).value);
  return Number.isFinite(v) ? v : null;
}

/**
 * Applies the clip effects VideoPad stores per clip that have a VideoEdit equivalent:
 * amplify, pan & zoom (as Ken Burns), transform and scale. Returns names of the others.
 */
function applyEffects(fx: Fields, clip: Clip): string[] {
  const skipped: string[] = [];
  for (let i = 0; i < Number(fx.size ?? 0); i++) {
    const type = fx[`type${i}`];
    const raw = fx[`data${i}`] ?? "";
    const data = parseRecord(raw);
    if (type === "1001") {
      clip.volume *= (effectValue(data, "amplify") ?? 100) / 100;
    } else if (type === "58") {
      // Pan & zoom: start and end rectangles of the source (left top right bottom, 0–1).
      const n = raw.split(" ").map(Number);
      const pose = (l: number, t: number, r: number, b: number) => {
        const scale = 1 / Math.max(0.01, r - l);
        return { scale, x: (0.5 - (l + r) / 2) * scale, y: (0.5 - (t + b) / 2) * scale };
      };
      if (n.length >= 8 && n.slice(0, 8).every(Number.isFinite)) clip.kenBurns = { from: pose(n[0], n[1], n[2], n[3]), to: pose(n[4], n[5], n[6], n[7]), ease: "linear" };
    } else if (type === "30") {
      clip.transform.scale *= effectValue(data, "scale") ?? 1;
      clip.transform.rotation += effectValue(data, "rotation") ?? 0;
    } else if (type === "34") {
      clip.transform.scale *= effectValue(data, "x") ?? 1;
    } else {
      skipped.push(EFFECT_NAMES[type] ?? `effect ${type}`);
    }
  }
  return skipped;
}

/** Builds the timeline from a parsed .vpj. Media ids are VideoPad library ids, to be replaced after import. */
export function planFromVpj(vpj: VpjFile, frame?: { width: number; height: number; fps: number }): VpjPlan {
  const warnings: string[] = [];
  const out = vpj.output;
  const sizeFromMedia = out.EditOutput_Resize === "0";
  const settings = frame ?? {
    width: Number(out.EditOutput_Width) || 1920,
    height: Number(out.EditOutput_Height) || 1080,
    fps: Math.round((Number(out.EditOutput_Framerate) || 30) * 1000) / 1000,
  };
  const lib = new Map(vpj.library.map((c) => [c.h, c]));
  const files = new Map<string, { path: string; kind: "video" | "audio" | "image" }>();
  const fileFor = (c: Fields): string | null => {
    // A video's audio is a separate library entry; both point at the same file.
    if (!c.path) return null;
    const key = c.path.toLowerCase();
    const kind = c.type === "2" ? "image" : c.type === "5" ? "audio" : "video";
    const existing = files.get(key);
    if (!existing || (existing.kind === "audio" && kind === "video")) files.set(key, { path: c.path, kind });
    return key;
  };

  // Tracks: VideoPad numbers video tracks bottom-up (Video Track 2 overlays Track 1).
  const trackMap = new Map<string, Track>();
  const tracks: Track[] = [];
  let vCount = 0;
  let aCount = 0;
  for (const t of vpj.tracks) {
    const kind = t.type === "1" ? "video" : "audio";
    const track: Track = {
      id: uid(),
      kind,
      name: kind === "video" ? `V${++vCount}` : `A${++aCount}`,
      muted: t.output === "0",
      locked: t.locked === "1",
      hidden: false,
      volume: t.volume !== undefined ? Number(t.volume) / 100 : 1,
      pan: t.pan ? Number(t.pan) / 100 : undefined,
      solo: t.solo === "1" || undefined,
    };
    tracks.push(track);
    trackMap.set(t.h, track);
  }

  const effects = new Map(vpj.effects.map((e) => [e.hclip, e]));
  // Unsupported things are counted and reported once, not per clip.
  const unsupported = new Map<string, number>();
  const note = (what: string) => unsupported.set(what, (unsupported.get(what) ?? 0) + 1);
  const byVpId = new Map<string, Clip>();
  const clips: Clip[] = [];
  for (const tc of vpj.trackClips) {
    const track = trackMap.get(tc.htrack);
    const original = lib.get(tc.horiginalclip);
    if (!track || !original) {
      warnings.push(`skipped clip ${tc.name ?? tc.h}: unknown track or source`);
      continue;
    }
    const start = ms(tc.offset);
    const inS = ms(tc.in);
    const outS = ms(tc.out);
    const clip: Clip = {
      id: uid(),
      mediaId: "",
      trackId: track.id,
      start,
      in: inS,
      out: Math.max(outS, inS + 0.04),
      name: tc.name ?? original.name ?? "",
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      volume: 1,
    };
    if (original.type === "4") {
      const { style, y } = textStyle(original, settings);
      // Titles have no source, so their in-point is zero.
      clip.in = 0;
      clip.out = outS - inS;
      clip.text = style;
      clip.transform.y = y;
      clip.name = style.content.split("\n").find((l) => l.trim())?.trim().slice(0, 40) || clip.name;
    } else {
      const key = fileFor(original);
      if (!key) {
        note(original.type === "0" ? "special titles (counters, lines)" : "clips without a file");
        continue;
      }
      clip.mediaId = key;
      if (track.kind === "video" && original.type === "2") clip.transform.fit = "fit";
    }
    if (original.note) clip.notes = [{ id: uid(), t: clip.in, duration: 0, title: original.note, text: "", color: "yellow" }];

    const fx = effects.get(tc.h);
    if (fx) {
      const db = (Number(fx.voll ?? 0) + Number(fx.volr ?? 0)) / 2 / 1000;
      if (db) clip.volume = Math.pow(10, db / 20);
      if (fx.mute === "1") clip.disabled = true;
      if (Number(fx.speedchangef ?? 1) !== 1) note("speed changes");
      for (const name of applyEffects(fx, clip)) note(name);
      const points = Number(fx.fadepoints ?? 0);
      if (points > 0) {
        const kfs = [];
        for (let k = 0; k < points; k++) {
          // Fade points are clip-relative milliseconds; -1 means silence, 0 the clip's own level.
          const gain = Math.max(0, 1 + Number(fx[`volume${k}`] ?? 0));
          kfs.push({ t: clip.in + ms(fx[`pos${k}`]), v: gain * clip.volume, ease: "linear" as const });
        }
        clip.keyframes = { volume: kfs.sort((a, b) => a.t - b.t) };
      }
    }
    const fadeIn = ms(tc.fadeinduration);
    if (fadeIn > 0) clip.fadeIn = Math.min(fadeIn, clip.out - clip.in);
    clips.push(clip);
    byVpId.set(tc.h, clip);
  }
  if (unsupported.size)
    warnings.push(`not carried over: ${[...unsupported].map(([what, n]) => `${what} (${n})`).join(", ")}`);

  // Transitions: between two clips, or a fade at the start/end of one.
  for (const tr of vpj.transitions) {
    const a = byVpId.get(tr.hclipa);
    const b = byVpId.get(tr.hclipb);
    const d = ms(tr.vpduration) || 1;
    if (a && b) {
      a.transitionOut = { kind: "dissolve", duration: d };
    } else if (a) {
      a.fadeOut = Math.min(d, a.out - a.in);
    } else if (b) {
      b.fadeIn = Math.min(d, b.out - b.in);
    }
  }

  // VideoPad projects often have many tracks: start them compact so audio is visible without scrolling.
  if (tracks.length > 3) for (const t of tracks) t.height = 34;
  return { settings, sizeFromMedia, files, tracks, clips, warnings };
}
