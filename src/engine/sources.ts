// Media elements backing clips: one <video> per clip, one <img> per still.
// (Preview audio is scheduled separately, see audioScheduler.ts.)
import { fileUrl } from "../lib/backend";
import { audioContext } from "./audioGraph";
import type { Clip, MediaItem } from "edit-shared/model/project";

const playbackUrl = (m: MediaItem) => fileUrl(m.playbackPath ?? m.path);

export const sharedAudioContext = audioContext;

export class SourcePool {
  private videos = new Map<string, HTMLVideoElement>();
  private images = new Map<string, HTMLImageElement>();
  /** When each clip's elements were last needed (performance.now()). */
  private lastUse = new Map<string, number>();
  /** Latest requested seek for an element that is still busy seeking. */
  private pendingSeek = new WeakMap<HTMLMediaElement, number>();
  /** Where each paused element was last sent: asking again for the same place must not restart the seek. */
  private asked = new WeakMap<HTMLMediaElement, number>();

  constructor(private onFrame: () => void = () => {}) {}

  video(clip: Clip, media: MediaItem): HTMLVideoElement {
    const url = playbackUrl(media);
    let v = this.videos.get(clip.id);
    if (v && v.dataset.url === url) return v;
    if (v) this.release(v);
    v = document.createElement("video");
    // Without CORS the canvas becomes tainted and export cannot read pixels.
    v.crossOrigin = "anonymous";
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.dataset.url = url;
    v.addEventListener("loadeddata", this.onFrame);
    // Playing moves it on: the next seek is a new one, wherever it goes.
    v.addEventListener("play", () => this.asked.delete(v!));
    v.addEventListener("seeked", () => {
      const pending = this.pendingSeek.get(v!);
      if (pending !== undefined) {
        this.pendingSeek.delete(v!);
        v!.currentTime = pending;
      }
      this.onFrame();
    });
    v.src = url;
    this.videos.set(clip.id, v);
    return v;
  }

  image(media: MediaItem): HTMLImageElement {
    let img = this.images.get(media.id);
    const url = playbackUrl(media);
    if (img && img.dataset.url === url) return img;
    img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.dataset.url = url;
    img.addEventListener("load", this.onFrame);
    img.src = url;
    this.images.set(media.id, img);
    return img;
  }

  /** Marks a clip's elements as in use right now. */
  touch(clipId: string) {
    this.lastUse.set(clipId, performance.now());
  }

  /**
   * Frees decoders of clips not used for `idleMs`: a long timeline otherwise keeps
   * one decoder (and its buffers) alive for every clip ever previewed.
   */
  releaseIdle(idleMs: number) {
    const now = performance.now();
    for (const [id, v] of this.videos) {
      if (now - (this.lastUse.get(id) ?? 0) > idleMs && v.paused) {
        this.release(v);
        this.videos.delete(id);
      }
    }
  }

  /** Frees every decoder that is not playing right now. */
  releaseAll() {
    this.lastUse.clear();
    this.releaseIdle(-1);
  }

  /** Number of live media elements (for diagnostics). */
  get size() {
    return this.videos.size;
  }

  hasVideo(clipId: string) {
    return this.videos.has(clipId);
  }

  /** Seeks without queueing a backlog: while busy, only the latest target is kept. */
  seek(el: HTMLMediaElement, time: number) {
    // Asked every frame while playback waits for the picture: seeking an element that is still
    // loading or seeking to the very same place starts it over, and it never gets there.
    if (this.asked.get(el) === time) return;
    this.asked.set(el, time);
    if (el.seeking) this.pendingSeek.set(el, time);
    else el.currentTime = time;
  }

  /** Pauses everything (e.g. when playback stops). */
  pauseAll() {
    for (const v of this.videos.values()) if (!v.paused) v.pause();
  }

  forEachVideo(fn: (clipId: string, el: HTMLVideoElement) => void) {
    this.videos.forEach((el, id) => fn(id, el));
  }

  /** Releases elements for clips that no longer exist. */
  prune(clipIds: Set<string>, mediaIds: Set<string>) {
    for (const [id, v] of this.videos) {
      if (!clipIds.has(id)) {
        this.release(v);
        this.videos.delete(id);
      }
    }
    for (const id of this.images.keys()) if (!mediaIds.has(id)) this.images.delete(id);
  }

  dispose() {
    this.prune(new Set(), new Set());
  }

  /** Frees one clip's video element (the clip now decodes through WebCodecs). */
  releaseVideo(clipId: string) {
    const v = this.videos.get(clipId);
    if (!v) return;
    this.release(v);
    this.videos.delete(clipId);
  }

  private release(v: HTMLVideoElement) {
    v.pause();
    v.removeAttribute("src");
    v.load();
  }

}

/** Resolves once `el` shows the frame at `time` (used by export). */
export function seekExact(el: HTMLVideoElement, time: number, timeoutMs = 20000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out decoding ${el.dataset.url} at ${time.toFixed(3)}s`));
    }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timer);
      el.removeEventListener("seeked", onSeeked);
      el.removeEventListener("loadedmetadata", start);
      el.removeEventListener("error", onError);
    };
    const onError = () => {
      cleanup();
      reject(new Error(`Cannot decode ${el.dataset.url}`));
    };
    const onSeeked = () => {
      if (el.readyState >= 2) {
        cleanup();
        resolve();
      } else {
        el.addEventListener("canplay", onSeeked, { once: true });
      }
    };
    const start = () => {
      const target = Math.max(0, Math.min(time, el.duration - 0.001));
      if (Math.abs(el.currentTime - target) < 1e-4 && el.readyState >= 2 && !el.seeking) {
        cleanup();
        resolve();
        return;
      }
      el.addEventListener("seeked", onSeeked);
      el.currentTime = target;
    };
    el.addEventListener("error", onError);
    if (el.readyState >= 1) start();
    else el.addEventListener("loadedmetadata", start, { once: true });
  });
}
