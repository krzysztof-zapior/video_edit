import { describe, expect, it } from "vitest";
import { colorRef, parseRecord, parseRtf, parseVpj, planFromVpj } from "./videopad";

const rec = (o: Record<string, string | number>) =>
  Object.entries(o)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");

const RTF =
  "{\\rtf1\\ansi\\ansicpg1250{\\fonttbl{\\f0\\fnil Arial;}}{\\colortbl ;\\red255\\green255\\blue255;\\red255\\green0\\blue0;}" +
  "\\pard\\cf1\\fs40 Za\\'bf\\'f3\\u322?\\'e6 \\cf2\\b\\fs60 RED\\b0\\cf1\\fs40\\par second line\\par}";

const sample = [
  "version=11",
  "folders=0",
  "clips=6",
  rec({ h: 1, type: 1, path: "C:\\media\\Clip.mp4", name: "Clip.mp4" }),
  rec({ h: 2, type: 5, path: "C:\\media\\clip.MP4", name: "Clip.mp4 audio" }),
  rec({ h: 3, type: 4, name: "Caption", richtext: RTF, usebackground: 1, backgroundcolor: 0xff0000, backgroundopacity: 128, valign: 2 }),
  rec({ h: 4, type: 2, path: "C:\\media\\photo.jpg", name: "photo.jpg" }),
  rec({ h: 5, type: 4, name: "Top", richtext: "{\\rtf1 Top line}", usebackground: 1, backgroundopacity: 0, valign: 0 }),
  rec({ h: 6, type: 0, newtype: 8, name: "Count" }),
  "tracks=3",
  rec({ h: 10, type: 1, volume: 100 }),
  rec({ h: 11, type: 1, volume: 100 }),
  rec({ h: 12, type: 2, volume: 50, pan: -20, output: 0 }),
  "trackclips=7",
  rec({ h: 20, htrack: 10, horiginalclip: 1, offset: 0, in: 1000, out: 5000 }),
  rec({ h: 21, htrack: 10, horiginalclip: 4, offset: 4000, in: 0, out: 3000, fadeinduration: 1000 }),
  rec({ h: 22, htrack: 11, horiginalclip: 3, offset: 500, in: 0, out: 2000 }),
  rec({ h: 23, htrack: 12, horiginalclip: 2, offset: 0, in: 1000, out: 5000 }),
  rec({ h: 25, htrack: 11, horiginalclip: 5, offset: 3000, in: 0, out: 1000 }),
  rec({ h: 26, htrack: 11, horiginalclip: 6, offset: 5000, in: 0, out: 1000 }),
  rec({ h: 24, htrack: 99, horiginalclip: 1, offset: 0, in: 0, out: 1000, name: "orphan" }),
  "transitions=2",
  rec({ hclipa: 20, hclipb: 21, vpduration: 1000 }),
  rec({ hclipa: 21, hclipb: 0, vpduration: 500 }),
  "effectchains=3",
  rec({ hclip: 21, size: 2, type0: 58, data0: "0 0 1 1 0.25 0.25 0.75 0.75 0 0", type1: 17, data1: "x1=value%3D10" }),
  rec({ hclip: 20, size: 1, type0: 1001, data0: "amplify=value%3D150.000000%26userdata%3D0%26keys%3D0" }),
  rec({ hclip: 23, voll: -6000, volr: -6000, fadepoints: 2, pos0: 0, volume0: -1, pos1: 1000, volume1: 0 }),
  "EditOutput_Width=1080&EditOutput_Height=1920&EditOutput_Framerate=29.97",
].join("\r\n");

describe("VideoPad import", () => {
  it("decodes records and colours", () => {
    expect(parseRecord("a=1&name=Hello+World%21&e=")).toEqual({ a: "1", name: "Hello World!", e: "" });
    expect(colorRef(0x0000ff)).toBe("#ff0000");
    expect(colorRef(0xff0000)).toBe("#0000ff");
  });

  it("reads RTF text with code-page and unicode characters and styled runs", () => {
    const runs = parseRtf(RTF);
    expect(runs.map((r) => r.text).join("")).toBe("Zażółć RED\nsecond line\n");
    const red = runs.find((r) => r.text === "RED")!;
    expect(red).toMatchObject({ bold: true, size: 60, color: "#ff0000", font: "Arial" });
    expect(runs[0]).toMatchObject({ bold: false, size: 40, color: "#ffffff" });
  });

  it("follows the footage size when VideoPad did not resize the output", () => {
    const resized = planFromVpj(parseVpj(sample));
    expect(resized.sizeFromMedia).toBe(false);
    const plain = parseVpj(sample.replace("EditOutput_Width=1080", "EditOutput_Resize=0&EditOutput_Width=768"));
    expect(planFromVpj(plain).sizeFromMedia).toBe(true);
    expect(planFromVpj(plain, { width: 1080, height: 1920, fps: 60 }).settings).toEqual({ width: 1080, height: 1920, fps: 60 });
  });

  it("rejects files that are not VideoPad projects", () => {
    expect(() => parseVpj("hello")).toThrow();
  });

  it("maps output, tracks, clips, captions, transitions and fades", () => {
    const plan = planFromVpj(parseVpj(sample));
    expect(plan.settings).toEqual({ width: 1080, height: 1920, fps: 29.97 });

    // The video and its audio share one file; the video kind wins.
    expect([...plan.files.values()]).toEqual([
      { path: "C:\\media\\Clip.mp4", kind: "video" },
      { path: "C:\\media\\photo.jpg", kind: "image" },
    ]);

    expect(plan.tracks.map((t) => t.name)).toEqual(["V1", "V2", "A1"]);
    expect(plan.tracks[2]).toMatchObject({ volume: 0.5, pan: -0.2, muted: true });

    expect(plan.clips).toHaveLength(5);
    expect(plan.warnings).toEqual([expect.stringContaining("orphan"), "not carried over: crop (1), special titles (counters, lines) (1)"]);
    const [video, photo, caption, audio, top] = plan.clips;

    expect(video).toMatchObject({ start: 0, in: 1, out: 5, mediaId: "c:\\media\\clip.mp4", volume: 1.5 });
    expect(video.transitionOut).toEqual({ kind: "dissolve", duration: 1 });
    expect(photo).toMatchObject({ start: 4, in: 0, out: 3, fadeOut: 0.5 });
    expect(photo.transform.fit).toBe("fit");
    expect(photo.fadeIn).toBe(1);
    // Pan & zoom into the middle quarter becomes a 2× Ken Burns zoom.
    expect(photo.kenBurns).toEqual({ from: { scale: 1, x: 0, y: 0 }, to: { scale: 2, x: 0, y: 0 }, ease: "linear" });

    // A top caption sits in the title-safe area near the top; opacity 0 means no box.
    expect(top.text?.background).toBeNull();
    expect(top.transform.y).toBeLessThan(-1920 * 0.3);

    // Captions become Text+ titles that keep their red, bold, larger word.
    const text = caption.text!;
    expect(caption).toMatchObject({ start: 0.5, in: 0, out: 2, mediaId: "" });
    expect(text.content).toBe("Zażółć RED\nsecond line");
    expect(text.color).toBe("#ffffff");
    expect(text.rich).toBe(true);
    expect(text.spans).toEqual([{ from: 7, to: 10, color: "#ff0000", weight: 700, scale: 1.5 }]);
    expect(text.background?.color).toBe("rgba(0,0,255,0.502)");
    expect(caption.transform.y).toBeGreaterThan(0);

    // -6 dB, faded in from silence over the first second.
    expect(audio.volume).toBeCloseTo(0.501, 3);
    expect(audio.keyframes?.volume?.map((k) => [k.t, +k.v.toFixed(3)])).toEqual([
      [1, 0],
      [2, 0.501],
    ]);
  });
});
