import { describe, expect, it } from "vitest";
import { defaultComp, defaultEq } from "./audio";
import { neutralGrade } from "edit-shared/model/grade";
import { lookPath } from "edit-shared/model/looks";
import { addNote, newNote } from "./notes";
import { addTrack, insertMedia, newProject, tracksOf } from "edit-shared/model/ops";
import { parseProject, ProjectFileError, serializeProject } from "./projectFile";
import { insertTitle } from "./titles";
import { setTransition } from "edit-shared/model/transitions";
import type { MediaItem, Project } from "edit-shared/model/project";

/** A project using every feature that ends up in the file. */
function everything(): Project {
  const p = newProject("Wszystko — ąęłóśźż");
  p.settings = { width: 1080, height: 1920, fps: 29.97, defaultFit: "fill" };
  const vid: MediaItem = {
    id: "vid", name: "film.mp4", path: "C:\\nagrania\\film.mp4", playbackPath: "C:\\cache\\film.mp4", kind: "video",
    duration: 20, width: 3840, height: 2160, fps: 29.97, hasVideo: true, hasAudio: true, videoCodec: "hevc", audioCodec: "aac",
    size: 123456789, thumbnail: "C:\\cache\\t.jpg", waveform: "C:\\cache\\w.png", status: "ready",
    description: "Ujęcie z drona", tags: ["dron", "intro"], color: "teal",
  };
  const snd: MediaItem = { ...vid, id: "snd", name: "sound123123.mp3", path: "C:\\x\\s.mp3", kind: "audio", hasVideo: false, width: 0, height: 0, fps: 0 };
  p.media.push(vid, snd);
  addNote(p, "media", "snd", { ...newNote(3.2, "skrzypnięcie", "red", 0.5), text: "drzwi" });

  const [v1, v2] = tracksOf(p, "video");
  const [a1, a2] = tracksOf(p, "audio");
  const [vA, aA] = insertMedia(p, vid, v1.id, 0);
  const [vB] = insertMedia(p, vid, v1.id, 20);
  insertMedia(p, snd, a2.id, 2);
  insertTitle(p, "lowerThird", v2.id, 1);
  setTransition(p, vA, { kind: "circle", duration: 1.5 });

  const a = p.clips.find((c) => c.id === vA)!;
  a.name = "o cyrklu";
  a.color = "green";
  a.disabled = false;
  a.volume = 0.8;
  a.transform = { x: 120, y: -40, scale: 1.3, rotation: 4, opacity: 0.9, fit: "fill" };
  a.keyframes = {
    scale: [{ t: 0, v: 1, ease: "easeInOut" }, { t: 5, v: 1.4, ease: "hold" }],
    x: [{ t: 1, v: 0, ease: "linear" }, { t: 2, v: 200, ease: "easeOut" }],
    opacity: [{ t: 0, v: 0, ease: "easeIn" }, { t: 1, v: 1, ease: "linear" }],
    lut: [{ t: 0, v: 1, ease: "linear" }, { t: 10, v: 0, ease: "linear" }],
  };
  a.fadeIn = 0.5;
  a.fadeOut = 1.25;
  a.kenBurns = { from: { scale: 1, x: 0, y: 0 }, to: { scale: 1.3, x: 0.05, y: -0.02 }, ease: "easeInOut" };
  a.intro = { kind: "slideLeft", duration: 0.6 };
  a.outro = { kind: "zoom", duration: 0.4 };
  const grade = neutralGrade();
  Object.assign(grade, { exposure: 0.4, contrast: 1.2, pivot: 0.4, saturation: 0.8, temperature: 20, tint: -5 });
  grade.lift = { x: 0.1, y: -0.2, m: -0.03 };
  grade.gain = { x: 0, y: 0.3, m: 0.1 };
  grade.curves.master = [[0, 0], [0.3, 0.25], [1, 1]];
  grade.lut = { path: lookPath("sepia"), name: "Sepia", intensity: 0.7 };
  a.grade = grade;
  addNote(p, "clip", a.id, { ...newNote(2, "wejście lektora", "orange", 1.5), text: "zbliżenie" });

  const audioA = p.clips.find((c) => c.id === aA)!;
  audioA.keyframes = { volume: [{ t: 0, v: 1, ease: "linear" }, { t: 4, v: 0.3, ease: "easeOut" }] };
  p.clips.find((c) => c.id === vB)!.disabled = true;

  Object.assign(a1, { pan: -0.4, solo: true, height: 120, volume: 0.7, eq: { ...defaultEq(), low: { freq: 150, gain: 3 } }, comp: defaultComp() });
  Object.assign(a2, { muted: true, locked: true, name: "Muzyka" });
  Object.assign(v2, { hidden: true });
  addTrack(p, "video");

  p.markIn = 1.5;
  p.markOut = 9;
  p.masterVolume = 0.85;
  addNote(p, "timeline", "", { ...newNote(6, "Rozdział 2", "purple"), text: "" });
  return p;
}

describe("project file", () => {
  it("round-trips every feature exactly", () => {
    const p = everything();
    const back = parseProject(serializeProject(p));
    expect(back).toEqual(p);
    // Byte-identical when saved again: nothing is lost or reshaped on load.
    expect(serializeProject(back)).toBe(serializeProject(p));
  });

  it("covers the fields the editor stores", () => {
    const text = serializeProject(everything());
    for (const key of [
      "keyframes", "fadeIn", "kenBurns", "intro", "outro", "transitionOut", "grade", "curves", "lut", "notes", "color",
      "disabled", "text", "animIn", "background", "eq", "comp", "pan", "solo", "height", "markers", "masterVolume",
      "markIn", "markOut", "defaultFit", "description", "tags", "waveform", "playbackPath", "linkId",
    ]) {
      expect(text).toContain(`"${key}"`);
    }
  });

  it("re-checks media saved mid-import and rejects other files", () => {
    const p = everything();
    p.media[0].status = "optimizing";
    expect(parseProject(serializeProject(p)).media[0].status).toBe("importing");
    expect(() => parseProject("{}")).toThrow(ProjectFileError);
    expect(() => parseProject("not json")).toThrow(ProjectFileError);
  });
});

describe("recovery copies", () => {
  it("opens an autosave snapshot as a project", () => {
    const p = newProject("Kopia");
    const parsed = parseProject(JSON.stringify({ savedAt: 1, projectPath: null, project: p }));
    expect(parsed.name).toBe("Kopia");
  });
});
