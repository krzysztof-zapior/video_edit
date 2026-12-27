// Title templates and creation of text clips.
import { uid } from "edit-shared/id";
import { clearRange, findTrack, makeRoom, type PlaceMode } from "edit-shared/model/ops";
import type { Clip, ClipTransform, Motion, Project, TextStyle } from "edit-shared/model/project";

export const TITLE_TEMPLATES = ["title", "textPlus", "lowerThird", "subtitle", "shortsCaption", "typewriter", "endCredits"] as const;
export type TitleTemplate = (typeof TITLE_TEMPLATES)[number];

export const DEFAULT_TITLE_DURATION = 5;

export const BASE_TEXT: TextStyle = {
  content: "Title",
  font: "Segoe UI",
  size: 96,
  weight: 700,
  italic: false,
  color: "#ffffff",
  align: "center",
  lineHeight: 1.2,
  letterSpacing: 0,
  stroke: null,
  shadow: { color: "rgba(0,0,0,0.6)", blur: 12, x: 0, y: 4 },
  background: null,
  animIn: "fade",
  animOut: "fade",
  animDuration: 0.5,
};

interface Template {
  text: Partial<TextStyle>;
  /** Position as fractions of the frame (offset from centre). */
  pos?: { x: number; y: number };
  intro?: Motion;
  outro?: Motion;
}

/** Sizes are relative to the shorter frame edge so templates suit 16:9 and 9:16 alike. */
function template(name: TitleTemplate, unit: number): Template {
  switch (name) {
    case "title":
      return { text: { content: "Your Title", size: unit * 0.11, weight: 800, animIn: "pop", animOut: "fade" } };
    case "textPlus":
      return {
        text: {
          content: "Mixed STYLE title",
          size: unit * 0.09,
          weight: 700,
          rich: true,
          spans: [{ from: 6, to: 11, color: "#ffd34d", weight: 900, scale: 1.3 }],
          glow: { color: "#ff9d2e", radius: unit * 0.025, strength: 1.5, delay: 0.6, rise: 1 },
          animIn: "pop",
          animOut: "fade",
        },
      };
    case "lowerThird":
      return {
        text: {
          content: "Name Surname\nRole or place",
          size: unit * 0.045,
          weight: 600,
          align: "left",
          shadow: null,
          background: { color: "rgba(10,12,18,0.72)", padding: unit * 0.02, radius: unit * 0.008 },
          animIn: "none",
          animOut: "fade",
        },
        pos: { x: -0.27, y: 0.32 },
        intro: { kind: "slideLeft", duration: 0.5 },
      };
    case "subtitle":
      return {
        text: {
          content: "Subtitle text",
          size: unit * 0.05,
          weight: 600,
          shadow: null,
          stroke: { color: "#000000", width: unit * 0.006 },
          animIn: "fade",
          animOut: "fade",
          animDuration: 0.2,
        },
        pos: { x: 0, y: 0.38 },
      };
    case "shortsCaption":
      return {
        text: {
          content: "WATCH THIS",
          font: "Impact",
          size: unit * 0.11,
          weight: 400,
          color: "#ffe14d",
          shadow: { color: "rgba(0,0,0,0.5)", blur: 0, x: unit * 0.006, y: unit * 0.006 },
          stroke: { color: "#000000", width: unit * 0.012 },
          animIn: "words",
          animOut: "pop",
          animDuration: 0.6,
        },
        pos: { x: 0, y: 0.18 },
      };
    case "typewriter":
      return {
        text: { content: "Typing out a message…", font: "Consolas", size: unit * 0.05, weight: 400, animIn: "typewriter", animOut: "fade", animDuration: 1.5 },
      };
    case "endCredits":
      return {
        text: {
          content: "Directed by\nYour Name\n\nEdited with\nVideoEdit",
          size: unit * 0.05,
          weight: 500,
          lineHeight: 1.5,
          animIn: "none",
          animOut: "none",
          roll: true,
        },
      };
  }
}

/** Places a title on a video track (see PlaceMode for what happens to what is there). Returns the new clip id. */
export function insertTitle(p: Project, name: TitleTemplate, trackId: string, start: number, mode: PlaceMode = "overwrite"): string | null {
  const track = findTrack(p, trackId);
  if (!track || track.kind !== "video" || track.locked) return null;
  const { width, height } = p.settings;
  const tpl = template(name, Math.min(width, height));
  const transform: ClipTransform = {
    x: (tpl.pos?.x ?? 0) * width,
    y: (tpl.pos?.y ?? 0) * height,
    scale: 1,
    rotation: 0,
    opacity: 1,
  };
  const clip: Clip = {
    id: uid(),
    mediaId: "",
    trackId,
    start: Math.max(0, start),
    in: 0,
    out: DEFAULT_TITLE_DURATION,
    name: tpl.text.content?.split("\n")[0] ?? "Title",
    transform,
    volume: 1,
    text: { ...structuredClone(BASE_TEXT), ...structuredClone(tpl.text) },
    intro: tpl.intro,
    outro: tpl.outro,
  };
  if (mode === "overwrite") clearRange(p, trackId, clip.start, clip.start + DEFAULT_TITLE_DURATION, new Set());
  p.clips.push(clip);
  if (mode !== "overwrite") makeRoom(p, new Set([clip.id]), mode);
  return clip.id;
}

