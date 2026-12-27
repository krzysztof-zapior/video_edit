// Recently opened or saved projects (.vproj only: an imported VideoPad project
// joins the list once it has been saved in our format). Kept per computer.
let KEY = "videoedit.recentProjects";

/** Self-test runs keep their own list, so test projects never show up in the user's. */
export function useSeparateRecentList() {
  KEY = "videoedit.recentProjects.selftest";
}
const MAX = 12;
const EVENT = "videoedit:recent-changed";

export interface RecentProject {
  path: string;
  name: string;
  /** When it was last opened or saved (ms since epoch). */
  at: number;
}

export function recentProjects(): RecentProject[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((r) => r && typeof r.path === "string") : [];
  } catch {
    return [];
  }
}

function store(list: RecentProject[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // Not remembered this time.
  }
  window.dispatchEvent(new Event(EVENT));
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Puts a project at the top of the list. */
export function addRecent(path: string, name: string) {
  if (!/\.vproj$/i.test(path)) return;
  store([{ path, name, at: Date.now() }, ...recentProjects().filter((r) => !same(r.path, path))]);
}

export function removeRecent(path: string) {
  store(recentProjects().filter((r) => !same(r.path, path)));
}

export function clearRecent() {
  store([]);
}

/** Calls `fn` whenever the list changes; returns the unsubscribe function. */
export function onRecentChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}
