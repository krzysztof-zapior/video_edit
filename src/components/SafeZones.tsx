import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * Where Shorts / TikTok / Reels players cover a vertical video, as fractions of the
 * frame (approximate, the apps differ a little): the top bar, the like/comment/share
 * column on the right and the title, channel and sound lines at the bottom.
 */
const VERTICAL_ZONES = [
  { key: "top", x: 0, y: 0, w: 1, h: 0.1 },
  { key: "buttons", x: 0.86, y: 0.4, w: 0.14, h: 0.34 },
  { key: "caption", x: 0, y: 0.74, w: 1, h: 0.26 },
] as const;

/** Shaded areas the platform UI covers (vertical frames) or TV safe margins (others), over the viewer canvas. */
export function SafeZones({ canvas, frameW, frameH }: { canvas: HTMLCanvasElement | null; frameW: number; frameH: number }) {
  const { t } = useTranslation();
  const [geom, setGeom] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useEffect(() => {
    if (!canvas) return;
    const update = () => setGeom({ left: canvas.offsetLeft, top: canvas.offsetTop, width: canvas.offsetWidth, height: canvas.offsetHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [canvas]);
  if (!geom?.width) return null;
  const vertical = frameW / frameH < 0.7;
  const pct = (v: number) => `${v * 100}%`;
  return (
    <div className="safe-zones" style={{ left: geom.left, top: geom.top, width: geom.width, height: geom.height }}>
      {vertical ? (
        <>
          {VERTICAL_ZONES.map((z) => (
            <div key={z.key} className="safe-zone" style={{ left: pct(z.x), top: pct(z.y), width: pct(z.w), height: pct(z.h) }}>
              <span>{t(`viewer.safe.${z.key}`)}</span>
            </div>
          ))}
          <div className="safe-frame" style={{ left: "4%", top: "10%", width: "82%", height: "64%" }} />
        </>
      ) : (
        <>
          <div className="safe-frame" style={{ left: "3.5%", top: "3.5%", width: "93%", height: "93%" }} />
          <div className="safe-frame title" style={{ left: "5%", top: "5%", width: "90%", height: "90%" }} />
        </>
      )}
    </div>
  );
}
