import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { measureMaster } from "../../engine/audioGraph";
import { readings } from "../../engine/loudness";

/** Platforms (YouTube, TikTok, Reels) play videos at about this loudness. */
const TARGET = -14;
/** The bar spans this range, LUFS. */
const LOW = -40;
const HIGH = -5;

const fmt = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : "–∞");
const pos = (v: number) => `${(Math.min(HIGH, Math.max(LOW, v)) - LOW) / (HIGH - LOW) * 100}%`;

/** Live loudness of the master mix (EBU R128): momentary, short-term and integrated, against the -14 LUFS target. */
export function LoudnessMeter() {
  const { t } = useTranslation();
  const [r, setR] = useState({ m: -Infinity, s: -Infinity, i: -Infinity, max: -Infinity, sec: 0 });
  const [error, setError] = useState(false);

  useEffect(() => {
    measureMaster().catch(() => setError(true));
    const id = window.setInterval(
      () => setR({ m: readings.momentary(), s: readings.shortTerm(), i: readings.integrated(), max: readings.maxShortTerm, sec: readings.seconds }),
      100,
    );
    return () => window.clearInterval(id);
  }, []);

  const diff = Number.isFinite(r.i) ? r.i - TARGET : null;
  return (
    <div className="loudness" title={t("audio.loudness.hint")}>
      <div className="loudness-head">
        <span className="loudness-title">{t("audio.loudness.title")}</span>
        <button className="btn small" onClick={() => readings.reset()} title={t("audio.loudness.resetHint")}>
          {t("audio.loudness.reset")}
        </button>
      </div>
      {error ? (
        <p className="field-hint warn">{t("audio.loudness.unavailable")}</p>
      ) : (
        <>
          <div className="loudness-bar">
            <div className="loudness-rest" style={{ left: pos(r.s) }} />
            <div className="loudness-m" style={{ left: pos(r.m) }} />
            <div className="loudness-target" style={{ left: pos(TARGET) }} />
          </div>
          <div className="loudness-values">
            <span>
              M <b>{fmt(r.m)}</b>
            </span>
            <span>
              S <b>{fmt(r.s)}</b>
            </span>
            <span className="loudness-i">
              I <b>{fmt(r.i)}</b> LUFS
            </span>
          </div>
          <div className="loudness-note">
            {diff === null
              ? t("audio.loudness.playToMeasure")
              : t(Math.abs(diff) <= 1 ? "audio.loudness.onTarget" : diff > 0 ? "audio.loudness.tooLoud" : "audio.loudness.tooQuiet", {
                  lu: Math.abs(diff).toFixed(1),
                  sec: Math.round(r.sec),
                })}
            {Number.isFinite(r.max) && <span className="muted"> · {t("audio.loudness.maxS", { v: fmt(r.max) })}</span>}
          </div>
        </>
      )}
    </div>
  );
}
