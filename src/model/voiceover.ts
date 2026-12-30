// Where a recorded voiceover goes on the timeline.
import { addTrack, findTrack, insertMedia, tracksOf } from "edit-shared/model/ops";
import { clipEnd } from "edit-shared/model/time";
import type { MediaItem, Project, Track } from "edit-shared/model/project";

/** A take may touch its neighbours by this much (seconds): it is trimmed there rather than moved to another track. */
const TOUCH = 0.1;

const freeIn = (p: Project, trackId: string, from: number, to: number) =>
  !p.clips.some((c) => c.trackId === trackId && c.start < to - 1e-6 && clipEnd(c) > from + 1e-6);

/** Audio tracks in the order they are tried when `first` has no room: below it, then from the top. */
function others(p: Project, first: string): Track[] {
  const all = tracksOf(p, "audio");
  const i = all.findIndex((t) => t.id === first);
  return [...all.slice(i + 1), ...all.slice(0, Math.max(0, i))].filter((t) => !t.locked && !t.muted);
}

/**
 * The track a recording from `from` is aimed at: the active audio track unless a clip lies at that
 * very point, else one with nothing after it; undefined when a new one is needed.
 */
export function voiceTrack(p: Project, activeId: string | null, from: number): Track | undefined {
  const active = findTrack(p, activeId ?? "");
  if (active?.kind === "audio" && !active.locked && freeIn(p, active.id, from + TOUCH, from + 2 * TOUCH)) return active;
  return others(p, activeId ?? "").find((t) => freeIn(p, t.id, from + TOUCH, Infinity));
}

export interface Take {
  /** Stretch of the file to use, seconds. */
  in: number;
  out: number;
  /** Timeline time it starts at. */
  start: number;
}

/**
 * Lines a recording up with the timeline. `origin` is the timeline time the file's first sample
 * belongs to; the take runs from `from` to `to` on the timeline, as far as the file has sound for it.
 */
export function takeOf(origin: number, from: number, to: number, duration: number): Take | null {
  const start = Math.max(from, origin, 0);
  const take = { in: start - origin, out: Math.min(duration, to - origin), start };
  return take.out - take.in > 0.05 ? take : null;
}

/**
 * Places a take on `trackId`. Clips already there are never cut or covered: when they are in the
 * way, it goes to another free audio track, or a new one. Where it only touches a neighbour, its
 * own edge gives way. Returns the clip id.
 */
export function placeTake(p: Project, media: MediaItem, trackId: string, take: Take): string | null {
  const end = take.start + take.out - take.in;
  const slack = Math.min(TOUCH, (end - take.start) / 4);
  const ok = (t: Track | undefined) => !!t && t.kind === "audio" && !t.locked && freeIn(p, t.id, take.start + slack, end - slack);
  const wanted = findTrack(p, trackId);
  const track = ok(wanted) ? wanted! : (others(p, trackId).find(ok) ?? addTrack(p, "audio"));
  const near = p.clips.filter((c) => c.trackId === track.id && c.start < end && clipEnd(c) > take.start);
  const from = Math.max(take.start, ...near.filter((c) => c.start < take.start + slack).map(clipEnd));
  const to = Math.min(end, ...near.filter((c) => clipEnd(c) > end - slack).map((c) => c.start));
  take = { start: from, in: take.in + from - take.start, out: take.out - (end - to) };
  const [id] = insertMedia(p, { ...media, duration: take.out - take.in }, track.id, take.start, "overwrite");
  const clip = p.clips.find((c) => c.id === id);
  if (!clip) return null;
  clip.in = take.in;
  clip.out = take.out;
  return clip.id;
}

/** Device names without the beginning they all share (the sound card's name), cut at a word. */
export function shortNames<T extends { name: string }>(devices: T[]): T[] {
  if (devices.length < 2) return devices;
  const words = devices.map((d) => d.name.split(" "));
  let n = 0;
  while (words.every((w) => n < w.length - 1 && w[n] === words[0][n])) n++;
  return devices.map((d, i) => ({ ...d, name: words[i].slice(n).join(" ") }));
}
