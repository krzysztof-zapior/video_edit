import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { backend } from "../../lib/backend";
import { toDb } from "../../model/audio";

/** Bottom of the meter, dB. */
const FLOOR = -60;
/** How long the peak mark and the overdrive warning stay, ms. */
const HOLD = 2000;
/** Peaks this close to full scale are cut off. */
const OVERDRIVEN = 0.99;

/** "−16 dB"; the quietest end reads as such. */
const inDb = (db: number) => `${db <= FLOOR ? "≤ " : ""}${String(Math.round(Math.max(FLOOR, db))).replace("-", "−")} dB`;

const place = (peak: number) => Math.min(100, Math.max(0, (1 - toDb(peak) / FLOOR) * 100));

/** Sensitivity of the microphone with a live meter to set it by. */
export function MicLevel({ device }: { device?: string }) {
  const { t } = useTranslation();
  /** dB. undefined: not known yet; null: out of the program's reach. */
  const [volume, setVolume] = useState<number | null>();
  const [level, setLevel] = useState({ now: 0, top: 0 });
  const [error, setError] = useState<string | null>(null);
  const top = useRef({ peak: 0, at: 0 });

  useEffect(() => {
    let gone = false;
    backend.micVolume(device).then(
      (v) => !gone && setVolume(v),
      () => !gone && setVolume(null),
    );
    const stop = backend.micMonitor(device, (e) => {
      if (gone || e === "clipped") return;
      if ("failed" in e) return setError(e.failed);
      const at = performance.now();
      if (e.level >= top.current.peak || at - top.current.at > HOLD) top.current = { peak: e.level, at };
      setLevel({ now: e.level, top: top.current.peak });
    });
    return () => {
      gone = true;
      stop();
    };
  }, [device]);

  // While dragging, only the newest value is sent once the previous one has been set.
  const wanted = useRef<number | null>(null);
  const sending = useRef(false);
  const change = async (v: number) => {
    setVolume(v);
    top.current = { peak: 0, at: 0 };
    wanted.current = v;
    if (sending.current) return;
    sending.current = true;
    try {
      while (wanted.current !== null) {
        const next = wanted.current;
        wanted.current = null;
        await backend.micSetVolume(next, device);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      sending.current = false;
    }
  };

  const loud = level.top >= OVERDRIVEN;
  return (
    <div className="mic-level">
      {typeof volume === "number" && (
        <label title={t("record.gainHint")}>
          <span className="mic-level-head">
            <span>{t("record.gain")}</span>
            <span>{inDb(volume)}</span>
          </span>
          <input type="range" min={FLOOR} max={Math.max(0, Math.ceil(volume))} step={1} value={volume} onChange={(e) => void change(Number(e.target.value))} />
        </label>
      )}
      <div className="mic-level-head">
        <span>{t("record.peak")}</span>
        <span>{inDb(toDb(level.top))}</span>
      </div>
      <div className="mic-meter">
        <i style={{ width: `${100 - place(level.now)}%` }} />
        {level.top > 0 && <b style={{ left: `calc(${place(level.top)}% - 2px)` }} />}
      </div>
      <p className={`field-hint ${loud || error ? "warn" : ""}`}>{error ?? (loud ? t("record.tooLoud") : t("record.speak"))}</p>
      <p className="field-hint">{t(volume === null ? "record.gainSystem" : "record.gainHint")}</p>
    </div>
  );
}
