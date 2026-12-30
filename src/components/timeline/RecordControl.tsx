import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { setRecordSettings, toggleRecording, useRecorder } from "../../engine/recorder";
import { backend } from "../../lib/backend";
import { Icon } from "edit-shared/Icon";
import { shortNames, voiceTrack } from "../../model/voiceover";
import { useEditor } from "../../store/editor";
import { MicLevel } from "./MicLevel";

/** Record button of the timeline toolbar, its settings and the count-in. */
export function RecordControl() {
  const { t } = useTranslation();
  const phase = useRecorder((s) => s.phase);
  const count = useRecorder((s) => s.count);
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const busy = phase !== "idle";

  const togglePanel = () => {
    if (place) return setPlace(null);
    const r = ref.current!.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - 348));
    // Opens to the side with more room.
    const above = r.top > window.innerHeight / 2;
    setPlace({
      left,
      maxHeight: (above ? r.top : window.innerHeight - r.bottom) - 12,
      ...(above ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    });
  };

  useEffect(() => {
    if (!place) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === "Escape") setPlace(null);
      } else if (!ref.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node)) setPlace(null);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [place]);

  return (
    <>
      <span className="record-control" ref={ref}>
        <button
          className={`btn small record-btn ${busy ? "on" : ""}`}
          title={`${t(busy ? "record.stop" : "record.startHint")} (R)`}
          disabled={phase === "saving"}
          onClick={() => {
            setPlace(null);
            void toggleRecording();
          }}
        >
          <i className="record-dot" /> {phase === "recording" ? <Elapsed /> : t("record.button")}
        </button>
        <button className={`icon-btn record-more ${place ? "active" : ""}`} title={t("record.settings")} aria-label={t("record.settings")} disabled={busy} onClick={togglePanel}>
          <Icon name="settings" size={14} />
        </button>
      </span>
      {place &&
        !busy &&
        createPortal(
          <div className="context-menu record-menu" style={place} ref={menu}>
            <Settings />
          </div>,
          document.body,
        )}
      {phase === "countIn" &&
        createPortal(
          <div className="record-count" role="status">
            <b>{count}</b>
            <span>{t("record.countHint")}</span>
          </div>,
          document.body,
        )}
    </>
  );
}

function Elapsed() {
  const from = useRecorder((s) => s.from);
  const seconds = useEditor((s) => Math.max(0, Math.floor(s.playhead - from)));
  return <span className="record-time">{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</span>;
}

function Settings() {
  const { t } = useTranslation();
  const s = useRecorder((r) => r.settings);
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const track = useEditor((e) => voiceTrack(e.project, e.activeTrackId, e.playhead)?.name);
  useEffect(() => {
    void backend.recordDevices().then((d) => setDevices(shortNames(d)), () => {});
  }, []);

  return (
    <>
      <div className="recent-head">{t("record.settings")}</div>
      <label className="field">
        <span>{t("record.device")}</span>
        <select value={s.device} onChange={(e) => setRecordSettings({ device: e.target.value })}>
          <option value="">{t("record.defaultDevice")}</option>
          {devices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
          {s.device && !devices.some((d) => d.id === s.device) && <option value={s.device}>{t("record.missingDevice")}</option>}
        </select>
      </label>
      <MicLevel key={s.device} device={s.device || undefined} />
      <label className="field">
        <span>{t("record.countIn")}</span>
        <select value={s.countIn} onChange={(e) => setRecordSettings({ countIn: Number(e.target.value) })}>
          {[0, 3, 5].map((n) => (
            <option key={n} value={n}>
              {n ? `${n} s` : t("record.noCountIn")}
            </option>
          ))}
        </select>
      </label>
      <label className="toggle" title={t("record.denoiseHint")}>
        <input type="checkbox" checked={s.denoise} onChange={(e) => setRecordSettings({ denoise: e.target.checked })} />
        {t("record.denoise")}
      </label>
      <label className="toggle" title={t("record.playSoundHint")}>
        <input type="checkbox" checked={s.playSound} onChange={(e) => setRecordSettings({ playSound: e.target.checked })} />
        {t("record.playSound")}
      </label>
      <label className="field" title={t("record.syncHint")}>
        <span>{t("record.sync")}</span>
        <input type="number" step={10} min={-1000} max={1000} value={s.syncMs} onChange={(e) => setRecordSettings({ syncMs: Math.max(-1000, Math.min(1000, Number(e.target.value) || 0)) })} />
      </label>
      <p className="recent-hint">{t("record.target", { track: track ?? t("record.newTrack") })}</p>
    </>
  );
}
