// Importing files into the media pool: probe, thumbnail, playability check.
import { backend, basename, fileUrl } from "../lib/backend";
import { uid } from "edit-shared/id";
import type { MediaItem } from "edit-shared/model/project";
import { folderOrTop } from "../model/folders";
import { useEditor } from "../store/editor";

export const MEDIA_EXTENSIONS = [
  "mp4", "mov", "m4v", "mkv", "webm", "avi", "mts", "m2ts", "wmv", "flv", "mpg", "mpeg", "3gp",
  "mp3", "wav", "m4a", "aac", "flac", "ogg", "opus", "wma", "aiff", "aif",
  "png", "jpg", "jpeg", "bmp", "webp", "gif", "tif", "tiff",
];

/** Checks whether the WebView can decode the file itself; otherwise it needs optimizing. */
function canPreview(item: MediaItem, timeoutMs = 10000): Promise<boolean> {
  return new Promise((resolve) => {
    const url = fileUrl(item.playbackPath ?? item.path);
    let el: HTMLMediaElement | HTMLImageElement;
    const done = (ok: boolean) => {
      clearTimeout(timer);
      if (el instanceof HTMLMediaElement) {
        el.removeAttribute("src");
        el.load();
      }
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    if (item.kind === "image") {
      const img = new Image();
      el = img;
      img.crossOrigin = "anonymous";
      img.onload = () => done(img.naturalWidth > 0);
      img.onerror = () => done(false);
      img.src = url;
      return;
    }
    const media = item.kind === "video" ? document.createElement("video") : new Audio();
    el = media;
    media.crossOrigin = "anonymous";
    media.muted = true;
    media.preload = "auto";
    media.onerror = () => done(false);
    // A decoded first frame proves the codec works, not just the container.
    media.onloadeddata = () =>
      done(!(media instanceof HTMLVideoElement) || (media.videoWidth > 0 && media.videoHeight > 0));
    media.src = url;
  });
}

async function importOne(path: string, folder: string | null): Promise<string> {
  const st = useEditor.getState();
  const existing = st.project.media.find((m) => m.path === path);
  if (existing) return existing.id;

  const id = uid();
  st.addMedia({
    id,
    name: basename(path),
    path,
    kind: "video",
    duration: 0,
    width: 0,
    height: 0,
    fps: 0,
    hasVideo: false,
    hasAudio: false,
    size: 0,
    status: "importing",
    folderId: folderOrTop(st.project, folder) ?? undefined,
  });
  const update = (patch: Partial<MediaItem>) => useEditor.getState().updateMedia(id, patch);

  try {
    const info = await backend.probe(path);
    update({
      kind: info.kind,
      duration: info.duration,
      width: info.width,
      height: info.height,
      fps: info.fps,
      hasVideo: info.hasVideo,
      hasAudio: info.hasAudio,
      videoCodec: info.videoCodec ?? undefined,
      audioCodec: info.audioCodec ?? undefined,
      size: info.size,
    });
    if (info.kind !== "audio") {
      backend
        .thumbnail(path, info.kind === "video" ? Math.min(1, info.duration / 3) : 0)
        .then((thumbnail) => update({ thumbnail }))
        .catch(() => {});
    }
    if (info.hasAudio) {
      backend
        .waveform(path)
        .then((waveform) => update({ waveform }))
        .catch(() => {});
    }
    const item = useEditor.getState().project.media.find((m) => m.id === id);
    if (!item) return id;
    if (await canPreview(item)) {
      update({ status: "ready" });
    } else if (info.kind === "image") {
      throw new Error("Unsupported image format");
    } else {
      update({ status: "optimizing" });
      const playbackPath = await backend.optimize(path, info.hasVideo);
      update({ playbackPath, status: "ready" });
    }
  } catch (e) {
    update({ status: "error", error: String(e) });
    useEditor.getState().toast("error", `${basename(path)}: ${e}`);
  }
  return id;
}

/**
 * Re-checks media after a project is opened: flags missing files and rebuilds
 * optimized copies that were deleted from the cache.
 */
export async function revalidateMedia(item: MediaItem) {
  const update = (patch: Partial<MediaItem>) => useEditor.getState().updateMedia(item.id, patch);
  if (!(await backend.fileExists(item.path))) {
    update({ status: "error", error: "File not found" });
    return;
  }
  if (item.kind !== "audio" && !(item.thumbnail && (await backend.fileExists(item.thumbnail)))) {
    backend
      .thumbnail(item.path, item.kind === "video" ? Math.min(1, item.duration / 3) : 0)
      .then((thumbnail) => update({ thumbnail }))
      .catch(() => {});
  }
  if (item.hasAudio && !(item.waveform && (await backend.fileExists(item.waveform)))) {
    backend
      .waveform(item.path)
      .then((waveform) => update({ waveform }))
      .catch(() => {});
  }
  const needsWork =
    item.status !== "ready" || (item.playbackPath && !(await backend.fileExists(item.playbackPath)));
  if (!needsWork) return;
  try {
    update({ playbackPath: undefined, status: "importing", error: undefined });
    if (await canPreview({ ...item, playbackPath: undefined })) {
      update({ status: "ready" });
    } else {
      update({ status: "optimizing" });
      update({ playbackPath: await backend.optimize(item.path, item.hasVideo), status: "ready" });
    }
  } catch (e) {
    update({ status: "error", error: String(e) });
  }
}

/** Imports files (up to three at a time) into a library folder (the open one) and resolves with their media ids, in order. */
export async function importFiles(paths: string[], folder = useEditor.getState().folderId): Promise<string[]> {
  const files = paths.filter((p) => MEDIA_EXTENSIONS.includes(p.split(".").pop()?.toLowerCase() ?? ""));
  const results: string[] = new Array(files.length);
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      results[i] = await importOne(files[i], folder);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return results;
}

/** Waits until a media item has finished importing (ready or error). */
export function whenSettled(id: string): Promise<MediaItem | undefined> {
  return new Promise((resolve) => {
    const check = () => {
      const m = useEditor.getState().project.media.find((x) => x.id === id);
      if (!m || m.status === "ready" || m.status === "error") {
        unsub();
        resolve(m);
        return true;
      }
      return false;
    };
    const unsub = useEditor.subscribe(check);
    check();
  });
}
