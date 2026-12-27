// "Remove silence": the pauses in a clip's sound found from its loudness readings,
// then cut out of the timeline (jump cuts), or only cut apart for checking by hand.
import { expandLinked, findMedia, findTrack, splitClips } from "edit-shared/model/ops";
import { mergeSpans, silenceCuts, type SilenceOptions, type Span } from "./speech";
import { clipEnd, clipSpeed, toSource } from "edit-shared/model/time";
import type { Clip, Project } from "edit-shared/model/project";

/** A clip and its linked partners, and the one whose sound decides where the pauses are. */
export interface SilenceGroup {
  clips: Clip[];
  voice: Clip;
  path: string;
}

/** The selection as groups of linked clips that have sound. */
export function silenceGroups(p: Project, ids: Iterable<string>): SilenceGroup[] {
  const all = expandLinked(p, ids);
  const seen = new Set<string>();
  const out: SilenceGroup[] = [];
  for (const id of all) {
    if (seen.has(id)) continue;
    const c = p.clips.find((x) => x.id === id);
    if (!c) continue;
    const clips = c.linkId ? p.clips.filter((x) => x.linkId === c.linkId) : [c];
    clips.forEach((x) => seen.add(x.id));
    const sounding = clips.filter((x) => findMedia(p, x.mediaId)?.hasAudio && !x.disabled);
    // Prefer the clip on an audio track: that is the sound that is heard.
    const voice = sounding.find((x) => findTrack(p, x.trackId)?.kind === "audio") ?? sounding[0];
    if (voice) out.push({ clips, voice, path: findMedia(p, voice.mediaId)!.path });
  }
  return out;
}

/** The pauses of a group on the timeline, whole frames, inside its voice clip. */
export function groupPauses(g: SilenceGroup, levels: Float32Array, o: SilenceOptions, fps: number): Span[] {
  const c = g.voice;
  const s0 = toSource(c, c.in);
  const s1 = toSource(c, c.out);
  const sp = clipSpeed(c);
  const out: Span[] = [];
  for (const s of silenceCuts(levels, s0, s1, o)) {
    // Rounded inwards, so a cut never reaches into a word; at the clip's own ends exactly to them (no slivers).
    const from = s.from <= s0 + 1e-6 ? c.start : Math.max(c.start, Math.ceil((c.start + (s.from - s0) / sp) * fps - 1e-6) / fps);
    const to = s.to >= s1 - 1e-6 ? clipEnd(c) : Math.min(clipEnd(c), Math.floor((c.start + (s.to - s0) / sp) * fps + 1e-6) / fps);
    if (to - from >= 1 / fps - 1e-9) out.push({ from, to });
  }
  return out;
}

/**
 * Cuts each span out of the given tracks: clips are split at both ends (linked partners
 * stay linked), what lies between is removed, and later clips on those tracks close up
 * (`remove`; `close` false leaves the gap); otherwise the clips are only split, for checking by hand.
 */
export function cutSpans(p: Project, spans: Span[], trackIds: Set<string>, remove: boolean, close = true) {
  const tracks = new Set([...trackIds].filter((id) => !findTrack(p, id)?.locked));
  const across = (t: number) => new Set(p.clips.filter((c) => tracks.has(c.trackId) && c.start < t - 1e-6 && clipEnd(c) > t + 1e-6).map((c) => c.id));
  // From the last one back, so earlier spans keep their place.
  for (const s of [...spans].sort((a, b) => b.from - a.from)) {
    const atFrom = across(s.from);
    if (atFrom.size) splitClips(p, s.from, atFrom);
    const atTo = across(s.to);
    if (atTo.size) splitClips(p, s.to, atTo);
    if (!remove) continue;
    const len = s.to - s.from;
    p.clips = p.clips.filter((c) => !(tracks.has(c.trackId) && c.start >= s.from - 1e-6 && clipEnd(c) <= s.to + 1e-6));
    if (close) for (const c of p.clips) if (tracks.has(c.trackId) && c.start >= s.to - 1e-6) c.start -= len;
  }
}

/** Tracks that close up with a group: its own, plus tracks set to move together. */
export function silenceTracks(p: Project, groups: SilenceGroup[]): Set<string> {
  const ids = new Set(groups.flatMap((g) => g.clips.map((c) => c.trackId)));
  for (const t of p.tracks) if (t.sync) ids.add(t.id);
  return ids;
}

/** Parts of `a` that also lie in `b` (both sorted, non-overlapping). */
function intersect(a: Span[], b: Span[]): Span[] {
  const out: Span[] = [];
  for (const x of a) {
    for (const y of b) {
      const from = Math.max(x.from, y.from);
      const to = Math.min(x.to, y.to);
      if (to - from > 1e-6) out.push({ from, to });
    }
  }
  return out;
}

/**
 * Pauses to cut when several groups are selected: a stretch goes only if every group
 * playing then is quiet in it, so one voice's pause never cuts into another's words.
 */
export function jointPauses(groups: SilenceGroup[], pauses: Span[][]): Span[] {
  let out = mergeSpans(pauses.flat());
  groups.forEach((g, i) => {
    // Where this group allows a cut: outside its voice clip, or in one of its pauses.
    const allowed = mergeSpans([{ from: -Infinity, to: g.voice.start }, { from: clipEnd(g.voice), to: Infinity }, ...pauses[i]]);
    out = intersect(out, allowed);
  });
  return mergeSpans(out);
}
