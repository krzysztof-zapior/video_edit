import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { meterLevels } from "../../engine/audioGraph";
import { compActive, eqActive, fromDb, isAudible, MIN_DB, toDb } from "../../model/audio";
import { tracksOf } from "edit-shared/model/ops";
import type { Track } from "edit-shared/model/project";
import { useEditor } from "../../store/editor";

const MAX_DB = 12;
const METER_FLOOR = -60;

/** Live L/R peak meter with a falling bar and a 1.5 s peak hold. */
export function Meter({ source }: { source: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const shown = [METER_FLOOR, METER_FLOOR];
    const hold = [METER_FLOOR, METER_FLOOR];
    const holdAt = [0, 0];
    let raf = 0;
    const frame = (now: number) => {
      const levels = meterLevels(source);
      const { width: w, height: h } = canvas;
      ctx.clearRect(0, 0, w, h);
      const barW = (w - 3) / 2;
      levels.forEach((lin, i) => {
        const db = Math.max(METER_FLOOR, toDb(lin));
        // Fast attack, slow release, like hardware meters.
        shown[i] = db > shown[i] ? db : Math.max(db, shown[i] - 0.9);
        if (db >= hold[i] || now - holdAt[i] > 1500) {
          hold[i] = db;
          holdAt[i] = now;
        }
        const x = i * (barW + 3);
        const y = (v: number) => h - ((v - METER_FLOOR) / -METER_FLOOR) * h;
        const grad = ctx.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, "#2f9e5e");
        grad.addColorStop(0.75, "#3fb57a");
        grad.addColorStop(0.85, "#e3b341");
        grad.addColorStop(0.95, "#e5534b");
        ctx.fillStyle = "#121316";
        ctx.fillRect(x, 0, barW, h);
        ctx.fillStyle = grad;
        ctx.fillRect(x, y(shown[i]), barW, h - y(shown[i]));
        ctx.fillStyle = hold[i] > -0.5 ? "#ff6b6b" : "#d9dae0";
        ctx.fillRect(x, y(hold[i]), barW, 2);
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [source]);
  return <canvas ref={ref} className="meter" width={22} height={180} />;
}

/** Vertical fader in dB; drag (Shift: fine) or double-click for 0 dB. */
export function Fader({ gain, onChange }: { gain: number; onChange: (gain: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const db = Math.max(MIN_DB, toDb(gain));
  const pos = (db - MIN_DB) / (MAX_DB - MIN_DB);
  const st = useEditor.getState;

  const drag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const rect = ref.current!.getBoundingClientRect();
    const startY = e.clientY;
    const startDb = db;
    st().beginGesture();
    const move = (ev: PointerEvent) => {
      const k = ev.shiftKey ? 0.2 : 1;
      const next = Math.min(MAX_DB, Math.max(MIN_DB, startDb - ((ev.clientY - startY) / rect.height) * (MAX_DB - MIN_DB) * k));
      onChange(fromDb(Math.round(next * 10) / 10));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      st().endGesture();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div
      className="fader"
      ref={ref}
      onPointerDown={drag}
      onDoubleClick={() => {
        st().beginGesture();
        onChange(1);
        st().endGesture();
      }}
    >
      <div className="fader-track" />
      <div className="fader-zero" style={{ bottom: `${((0 - MIN_DB) / (MAX_DB - MIN_DB)) * 100}%` }} />
      <div className="fader-cap" style={{ bottom: `calc(${pos * 100}% - 7px)` }} />
    </div>
  );
}

const fmtDb = (gain: number) => {
  const db = toDb(gain);
  return db <= MIN_DB ? "-∞" : `${db > 0 ? "+" : ""}${db.toFixed(1)}`;
};

function ChannelStrip({ track, selected, onSelect }: { track: Track; selected: boolean; onSelect: () => void }) {
  const { t } = useTranslation();
  const project = useEditor((s) => s.project);
  const st = useEditor.getState;
  const set = (fn: (tr: Track) => void, gesture = false) => {
    const apply = (p: typeof project) => {
      const tr = p.tracks.find((x) => x.id === track.id);
      if (tr) fn(tr);
    };
    if (gesture) st().editTransient(apply);
    else st().edit(apply);
  };
  const audible = isAudible(project, track);

  return (
    <div className={`strip ${selected ? "selected" : ""} ${audible ? "" : "silent"}`} onPointerDown={onSelect}>
      <div className="strip-name" title={track.name}>
        {track.name}
      </div>
      <div className="strip-fx">
        <span className={eqActive(track.eq) ? "on" : ""}>EQ</span>
        <span className={compActive(track.comp) ? "on" : ""}>DYN</span>
      </div>
      <label className="pan" title={t("audio.panHint")}>
        <input
          type="range"
          min={-1}
          max={1}
          step={0.01}
          value={track.pan ?? 0}
          onPointerDown={() => st().beginGesture()}
          onPointerUp={() => st().endGesture()}
          onChange={(e) => set((tr) => void (tr.pan = Number(e.target.value)), true)}
          onDoubleClick={() => set((tr) => void (tr.pan = 0))}
        />
        <span>{panLabel(track.pan ?? 0)}</span>
      </label>
      <div className="strip-body">
        <Meter source={track.id} />
        <Fader gain={track.volume} onChange={(g) => set((tr) => void (tr.volume = g), true)} />
      </div>
      <div className="strip-db">{fmtDb(track.volume)} dB</div>
      <div className="strip-buttons">
        <button className={`ms ${track.muted ? "mute-on" : ""}`} onClick={() => set((tr) => void (tr.muted = !tr.muted))} title={t("timeline.mute")}>
          M
        </button>
        <button className={`ms ${track.solo ? "solo-on" : ""}`} onClick={() => set((tr) => void (tr.solo = !tr.solo || undefined))} title={t("audio.solo")}>
          S
        </button>
      </div>
    </div>
  );
}

export const panLabel = (p: number) => (Math.abs(p) < 0.01 ? "C" : p < 0 ? `L${Math.round(-p * 100)}` : `R${Math.round(p * 100)}`);

/** Left/right slider (-1 … 1); double-click centres it. */
export function PanSlider({ value, onChange }: { value: number; onChange: (v: number, live: boolean) => void }) {
  const { t } = useTranslation();
  const st = useEditor.getState;
  return (
    <label className="pan-field" title={t("audio.panHint")}>
      <span className="pan-end">L</span>
      <input
        type="range"
        min={-1}
        max={1}
        step={0.01}
        value={value}
        onPointerDown={() => st().beginGesture()}
        onPointerUp={() => st().endGesture()}
        onChange={(e) => onChange(Number(e.target.value), true)}
        onDoubleClick={() => onChange(0, false)}
      />
      <span className="pan-end">R</span>
      <span className="pan-value">{panLabel(value)}</span>
    </label>
  );
}

/** Channel strips for every audio track plus the master bus. */
export function Mixer({ selectedTrack, onSelect }: { selectedTrack: string | null; onSelect: (id: string) => void }) {
  const { t } = useTranslation();
  const project = useEditor((s) => s.project);
  const master = project.masterVolume ?? 1;
  return (
    <div className="mixer">
      <div className="strips">
        {tracksOf(project, "audio").map((tr) => (
          <ChannelStrip key={tr.id} track={tr} selected={selectedTrack === tr.id} onSelect={() => onSelect(tr.id)} />
        ))}
      </div>
      <div className="strip master">
        <div className="strip-name">{t("audio.master")}</div>
        <div className="strip-fx" />
        <div className="pan" />
        <div className="strip-body">
          <Meter source="master" />
          <Fader gain={master} onChange={(g) => useEditor.getState().patchProject((p) => void (p.masterVolume = g))} />
        </div>
        <div className="strip-db">{fmtDb(master)} dB</div>
        <div className="strip-buttons" />
      </div>
    </div>
  );
}
