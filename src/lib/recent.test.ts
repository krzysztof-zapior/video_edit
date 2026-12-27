import { beforeEach, describe, expect, it, vi } from "vitest";

// Minimal browser globals for the list (it lives in localStorage and announces changes on window).
const data = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => void data.set(k, v),
});
const events = new EventTarget();
vi.stubGlobal("window", events);

const { addRecent, clearRecent, onRecentChange, recentProjects, removeRecent } = await import("./recent");

describe("recent projects", () => {
  beforeEach(() => data.clear());

  it("keeps .vproj files only, newest first, without duplicates", () => {
    addRecent("C:/a.vproj", "A");
    addRecent("C:/old.vpj", "VideoPad");
    addRecent("C:/b.vproj", "B");
    addRecent("c:/A.VPROJ", "A again");
    expect(recentProjects().map((r) => r.name)).toEqual(["A again", "B"]);
  });

  it("caps the list and supports removing and clearing", () => {
    for (let i = 0; i < 20; i++) addRecent(`C:/p${i}.vproj`, `P${i}`);
    expect(recentProjects()).toHaveLength(12);
    expect(recentProjects()[0].name).toBe("P19");
    removeRecent("C:/p19.vproj");
    expect(recentProjects()[0].name).toBe("P18");
    clearRecent();
    expect(recentProjects()).toEqual([]);
  });

  it("announces changes and survives broken storage", () => {
    const seen = vi.fn();
    const off = onRecentChange(seen);
    addRecent("C:/x.vproj", "X");
    off();
    addRecent("C:/y.vproj", "Y");
    expect(seen).toHaveBeenCalledTimes(1);
    data.set("videoedit.recentProjects", "{not json");
    expect(recentProjects()).toEqual([]);
  });
});
