import { ask } from "@tauri-apps/plugin-dialog";
import { useTranslation } from "react-i18next";
import { tracksOf } from "edit-shared/model/ops";
import { useEditor } from "../store/editor";
import { isGenerated } from "edit-shared/model/time";

/** Video formats offered in the viewer; the first of each shape is its default size. */
export const VIDEO_FORMATS = [
  { id: "landscape", w: 1920, h: 1080 },
  { id: "landscape4k", w: 3840, h: 2160 },
  { id: "vertical", w: 1080, h: 1920 },
  { id: "square", w: 1080, h: 1080 },
  { id: "portrait45", w: 1080, h: 1350 },
] as const;

const shapeOf = (w: number, h: number) => (w === h ? "square" : w > h ? "landscape" : "portrait");

/**
 * Picks the video's format. The timeline, the viewer and the render all follow it,
 * so what you see is what gets exported.
 */
export function FormatSelect() {
  const { t } = useTranslation();
  const { width, height } = useEditor((s) => s.project.settings);
  const current = VIDEO_FORMATS.find((f) => f.w === width && f.h === height);

  const choose = async (id: string) => {
    const f = VIDEO_FORMATS.find((x) => x.id === id);
    if (!f) return;
    const st = useEditor.getState();
    const before = shapeOf(width, height);
    const after = shapeOf(f.w, f.h);
    const fill = after !== "landscape";
    st.patchProject((p) => {
      p.settings.width = f.w;
      p.settings.height = f.h;
      p.settings.defaultFit = fill ? "fill" : "fit";
    });
    // The render follows the video format; a different size can still be chosen on Deliver.
    st.setOutputFormat(null);
    st.setViewOutput(false);
    // The chosen preset stays: Deliver highlights it again whenever the size matches it.
    try {
      const saved = JSON.parse(localStorage.getItem("videoedit.deliver") ?? "{}");
      localStorage.setItem("videoedit.deliver", JSON.stringify({ ...saved, width: f.w, height: f.h }));
    } catch {
      // Deliver simply starts from its own defaults.
    }

    const videoTracks = new Set(tracksOf(st.project, "video").map((x) => x.id));
    const footage = st.project.clips.filter((c) => videoTracks.has(c.trackId) && !isGenerated(c));
    if (before !== after && footage.length) {
      const yes = await ask(t(fill ? "format.askFill" : "format.askFit"), { title: "VideoEdit", kind: "info" });
      if (yes) {
        st.edit((p) => {
          for (const c of p.clips) if (videoTracks.has(c.trackId) && !isGenerated(c)) c.transform.fit = fill ? "fill" : undefined;
        });
      }
    }
  };

  return (
    <label className="format-select" title={t("format.hint")}>
      <span>{t("format.label")}</span>
      <select value={current?.id ?? "custom"} onChange={(e) => void choose(e.target.value)}>
        {VIDEO_FORMATS.map((f) => (
          <option key={f.id} value={f.id}>
            {t(`format.${f.id}`)} · {f.w}×{f.h}
          </option>
        ))}
        {!current && (
          <option value="custom">
            {t("settings.custom")} · {width}×{height}
          </option>
        )}
      </select>
    </label>
  );
}
