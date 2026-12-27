// One frame of the timeline as an image (a thumbnail, a still for social media), drawn
// at full size by the same compositor and exact frame decoding as the render.
import type { Clip, Project } from "edit-shared/model/project";
import { Compositor, sourcesAt, type OutputFormat, renderCanvas } from "edit-shared/engine/compositor";
import { FrameSource } from "edit-shared/engine/frameSource";
import { loadLut } from "./luts";
import { SourcePool, seekExact } from "./sources";
import { canDecode, videoIndex } from "edit-shared/engine/videoIndex";

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** The frame at timeline time `t` as PNG or JPEG bytes, at the timeline's (or `format`'s) size. */
export async function renderStill(p: Project, t: number, type: "image/png" | "image/jpeg", format?: OutputFormat): Promise<Uint8Array> {
  const width = even(format?.width ?? p.settings.width);
  const height = even(format?.height ?? p.settings.height);
  const luts = new Set(p.clips.map((c) => c.grade?.lut?.path).filter((x): x is string => !!x));
  await Promise.all([...luts].map((path) => loadLut(path)));

  const pool = new SourcePool();
  const compositor = new Compositor(renderCanvas(width, height));
  const sources = new Map<string, FrameSource>();
  const frames = new Map<string, VideoFrame>();
  try {
    await Promise.all(
      sourcesAt(p, t).map(async ({ clip, media, time }) => {
        const path = media.playbackPath ?? media.path;
        const idx = (await canDecode(path)) ? await videoIndex(path) : null;
        if (idx) {
          const src = new FrameSource(path, idx);
          sources.set(clip.id, src);
          src.want(time, 0.3);
          const t0 = performance.now();
          while (!src.failed && performance.now() - t0 < 8000) {
            const f = src.exactFrameAt(time);
            if (f) {
              frames.set(clip.id, f);
              return;
            }
            await new Promise((r) => setTimeout(r, 20));
          }
        }
        // Files the GPU decoder can't read come through a <video> element.
        await seekExact(pool.video(clip, media), time + 0.001);
      }),
    );
    await Promise.all(
      p.clips
        .map((c) => p.media.find((m) => m.id === c.mediaId))
        .filter((m) => m?.kind === "image")
        .map(async (m) => {
          const img = pool.image(m!);
          if (!img.complete || !img.naturalWidth) await img.decode();
        }),
    );
    compositor.render(p, t, width, height, {
      output: format ? { ...format, width, height } : undefined,
      resolve: (clip: Clip, media) =>
        media.kind === "image" ? pool.image(media) : media.kind === "video" ? (frames.get(clip.id) ?? pool.video(clip, media)) : null,
      rotation: (clip) => sources.get(clip.id)?.idx.rotation ?? 0,
    });
    const rgba = await compositor.readPixels();
    // Read back bottom-up: flip into an image.
    const img = new ImageData(width, height);
    const row = width * 4;
    for (let y = 0; y < height; y++) img.data.set(rgba.subarray((height - 1 - y) * row, (height - y) * row), y * row);
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d")!.putImageData(img, 0, 0);
    const blob = await canvas.convertToBlob({ type, quality: 0.95 });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    for (const s of sources.values()) s.close();
    pool.dispose();
    compositor.dispose();
  }
}
