import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { fileUrl } from "../../lib/backend";
import type { RGB } from "edit-shared/model/grade";
import { LOOK_IDS, lookFunction, lookPath, type LookId } from "edit-shared/model/looks";

const TW = 112;
const TH = 63;
const previews = new Map<string, string>();

/** Renders a thumbnail through each built-in look on the CPU (tiny images, so it is instant). */
async function makePreviews(thumbnail: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const missing = LOOK_IDS.filter((id) => !previews.has(`${thumbnail}|${id}`));
  if (missing.length) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = fileUrl(thumbnail);
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = TW;
    canvas.height = TH;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    // Cover-crop the thumbnail into the tile.
    const s = Math.max(TW / img.naturalWidth, TH / img.naturalHeight);
    ctx.drawImage(img, (TW - img.naturalWidth * s) / 2, (TH - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
    const source = ctx.getImageData(0, 0, TW, TH);
    for (const id of missing) {
      const fn = lookFunction(lookPath(id))!;
      const data = new ImageData(new Uint8ClampedArray(source.data), TW, TH);
      for (let i = 0; i < data.data.length; i += 4) {
        const c = fn([data.data[i] / 255, data.data[i + 1] / 255, data.data[i + 2] / 255] as RGB);
        data.data[i] = c[0] * 255;
        data.data[i + 1] = c[1] * 255;
        data.data[i + 2] = c[2] * 255;
      }
      ctx.putImageData(data, 0, 0);
      previews.set(`${thumbnail}|${id}`, canvas.toDataURL("image/jpeg", 0.85));
    }
  }
  for (const id of LOOK_IDS) out[id] = previews.get(`${thumbnail}|${id}`)!;
  return out;
}

interface Props {
  thumbnail: string | undefined;
  /** Current LUT path of the clip, to highlight the active look. */
  current: string | undefined;
  onPick: (id: LookId) => void;
}

/** Built-in looks (black & white, sepia, film…) previewed on the clip being graded. */
export function LooksGallery({ thumbnail, current, onPick }: Props) {
  const { t } = useTranslation();
  const [images, setImages] = useState<Record<string, string>>({});

  useEffect(() => {
    let alive = true;
    if (thumbnail) makePreviews(thumbnail).then((r) => alive && setImages(r), () => {});
    else setImages({});
    return () => {
      alive = false;
    };
  }, [thumbnail]);

  return (
    <div className="looks-grid">
      {LOOK_IDS.map((id) => (
        <button key={id} className={`look ${current === lookPath(id) ? "active" : ""}`} onClick={() => onPick(id)} title={t(`looks.${id}`)}>
          <span className={`look-thumb look-${id}`} style={images[id] ? { backgroundImage: `url("${images[id]}")` } : undefined} />
          <span className="look-name">{t(`looks.${id}`)}</span>
        </button>
      ))}
    </div>
  );
}
