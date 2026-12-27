import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LANGUAGES, setLanguage } from "../i18n";
import { AUTOSAVE_OPTIONS, autosaveSeconds, setAutosaveSeconds } from "../lib/autosave";
import { decoderCacheSeconds, player } from "../engine/player";
import { useEditor } from "../store/editor";
import { Icon } from "edit-shared/Icon";

export const RESOLUTION_PRESETS = [
  { label: "3840 × 2160 (4K UHD)", w: 3840, h: 2160 },
  { label: "2560 × 1440 (QHD)", w: 2560, h: 1440 },
  { label: "1920 × 1080 (Full HD)", w: 1920, h: 1080 },
  { label: "1280 × 720 (HD)", w: 1280, h: 720 },
  { label: "1080 × 1920 (9:16 · Shorts, Reels, TikTok)", w: 1080, h: 1920 },
  { label: "1080 × 1350 (4:5)", w: 1080, h: 1350 },
  { label: "1080 × 1080 (1:1)", w: 1080, h: 1080 },
];

export const FPS_OPTIONS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export function SettingsDialog() {
  const { t, i18n } = useTranslation();
  const open = useEditor((s) => s.settingsOpen);
  const setOpen = useEditor((s) => s.setSettingsOpen);
  const settings = useEditor((s) => s.project.settings);
  const patchProject = useEditor((s) => s.patchProject);
  const [w, setW] = useState(settings.width);
  const [h, setH] = useState(settings.height);
  const [fps, setFps] = useState(settings.fps);
  const [defaultFit, setDefaultFit] = useState(settings.defaultFit ?? "fit");
  const [autosave, setAutosave] = useState(autosaveSeconds);
  const [cacheSeconds, setCacheSeconds] = useState(decoderCacheSeconds);
  const [cached, setCached] = useState(0);
  useEffect(() => {
    if (open) setCached(player.cachedDecoders);
  }, [open]);

  useEffect(() => {
    if (open) {
      setW(settings.width);
      setH(settings.height);
      setFps(settings.fps);
      setDefaultFit(settings.defaultFit ?? "fit");
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  if (!open) return null;
  const preset = RESOLUTION_PRESETS.find((p) => p.w === w && p.h === h);

  const apply = () => {
    patchProject((p) => {
      p.settings.width = even(w);
      p.settings.height = even(h);
      p.settings.fps = fps;
      p.settings.defaultFit = defaultFit;
    });
    setOpen(false);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-head">
          <h2 id="settings-title">{t("settings.title")}</h2>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label={t("common.close")}>
            <Icon name="close" />
          </button>
        </div>

        <section className="form-section">
          <h3>{t("settings.general")}</h3>
          <label className="field">
            <span>{t("settings.language")}</span>
            <select value={i18n.language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t("settings.autosave")}</span>
            <select
              value={autosave}
              onChange={(e) => {
                const v = Number(e.target.value);
                setAutosave(v);
                setAutosaveSeconds(v);
              }}
            >
              {AUTOSAVE_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s === 0 ? t("settings.autosaveOff") : s < 60 ? t("settings.everySeconds", { n: s }) : t("settings.everyMinutes", { n: s / 60 })}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="form-section">
          <h3>{t("settings.performance")}</h3>
          <label className="field">
            <span>{t("settings.decoderCache")}</span>
            <select
              value={cacheSeconds}
              onChange={(e) => {
                const v = Number(e.target.value);
                setCacheSeconds(v);
                player.setDecoderCacheSeconds(v);
              }}
            >
              <option value={0}>{t("settings.cacheNever")}</option>
              <option value={10}>{t("settings.afterSeconds", { n: 10 })}</option>
              <option value={60}>{t("settings.afterMinutes", { n: 1 })}</option>
              <option value={300}>{t("settings.afterMinutes", { n: 5 })}</option>
            </select>
          </label>
          <p className="field-hint">{t("settings.decoderCacheHint")}</p>
          <div className="button-row">
            <span className="row-label">{t("settings.cachedNow", { n: cached })}</span>
            <button
              className="btn small"
              onClick={() => {
                player.clearCache();
                setCached(player.cachedDecoders);
              }}
            >
              {t("settings.clearCache")}
            </button>
          </div>
        </section>

        <section className="form-section">
          <h3>{t("settings.project")}</h3>
          <label className="field">
            <span>{t("settings.resolution")}</span>
            <select
              value={preset ? `${preset.w}x${preset.h}` : "custom"}
              onChange={(e) => {
                const p = RESOLUTION_PRESETS.find((r) => `${r.w}x${r.h}` === e.target.value);
                if (p) {
                  setW(p.w);
                  setH(p.h);
                }
              }}
            >
              {RESOLUTION_PRESETS.map((p) => (
                <option key={p.label} value={`${p.w}x${p.h}`}>
                  {p.label}
                </option>
              ))}
              <option value="custom">{t("settings.custom")}</option>
            </select>
          </label>
          <div className="field-row">
            <label className="field">
              <span>{t("settings.width")}</span>
              <input type="number" min={2} step={2} value={w} onChange={(e) => setW(Number(e.target.value))} />
            </label>
            <label className="field">
              <span>{t("settings.height")}</span>
              <input type="number" min={2} step={2} value={h} onChange={(e) => setH(Number(e.target.value))} />
            </label>
          </div>
          <label className="field">
            <span>{t("settings.frameRate")}</span>
            <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
              {FPS_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {f} fps
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t("settings.defaultFit")}</span>
            <select value={defaultFit} onChange={(e) => setDefaultFit(e.target.value as "fit" | "fill")}>
              <option value="fit">{t("inspector.scalingFit")}</option>
              <option value="fill">{t("inspector.scalingFill")}</option>
            </select>
          </label>
          <p className="field-hint">{t("settings.defaultFitHint")}</p>
        </section>

        <div className="modal-actions">
          <button className="btn" onClick={() => setOpen(false)}>
            {t("common.cancel")}
          </button>
          <button className="btn primary" onClick={apply}>
            {t("common.apply")}
          </button>
        </div>
      </div>
    </div>
  );
}
