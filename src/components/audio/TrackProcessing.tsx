import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { eqResponse, gainReduction } from "../../engine/audioGraph";
import { defaultComp, defaultEq } from "../../model/audio";
import type { Track, TrackComp, TrackEq } from "edit-shared/model/project";
import { useEditor } from "../../store/editor";
import { NumberField } from "../NumberField";
import { DuckFields } from "./AudioCleanup";

const W = 360;
const H = 150;
const F_MIN = 20;
const F_MAX = 20000;
const DB_RANGE = 18;
const xOf = (f: number) => (Math.log10(f / F_MIN) / Math.log10(F_MAX / F_MIN)) * W;
const yOf = (db: number) => H / 2 - (db / DB_RANGE) * (H / 2);

/** The EQ's combined frequency response, drawn from the same filters the preview uses. */
function EqGraph({ track }: { track: Track }) {
  const freqs = useMemo(() => {
    const a = new Float32Array(240);
    for (let i = 0; i < a.length; i++) a[i] = F_MIN * Math.pow(F_MAX / F_MIN, i / (a.length - 1));
    return a;
  }, []);
  const response = eqResponse(track, freqs);
  const d = Array.from(response, (db, i) => `${i ? "L" : "M"}${xOf(freqs[i]).toFixed(1)},${yOf(Math.max(-DB_RANGE, Math.min(DB_RANGE, db))).toFixed(1)}`).join("");
  const eq = track.eq ?? defaultEq();
  const handles: [number, number][] = [
    [eq.low.freq, eq.low.gain],
    [eq.mid.freq, eq.mid.gain],
    [eq.high.freq, eq.high.gain],
  ];
  return (
    <svg className="eq-graph" viewBox={`0 0 ${W} ${H}`}>
      {[100, 1000, 10000].map((f) => (
        <g key={f}>
          <line className="eq-grid" x1={xOf(f)} x2={xOf(f)} y1={0} y2={H} />
          <text className="eq-label" x={xOf(f) + 3} y={H - 4}>
            {f >= 1000 ? `${f / 1000}k` : f}
          </text>
        </g>
      ))}
      {[-12, -6, 6, 12].map((db) => (
        <line key={db} className="eq-grid" x1={0} x2={W} y1={yOf(db)} y2={yOf(db)} />
      ))}
      <line className="eq-zero" x1={0} x2={W} y1={yOf(0)} y2={yOf(0)} />
      <path className="eq-fill" d={`${d}L${W},${yOf(0)}L0,${yOf(0)}Z`} />
      <path className="eq-curve" d={d} />
      {handles.map(([f, g], i) => (
        <circle key={i} className={`eq-handle band-${i}`} cx={xOf(f)} cy={yOf(g)} r={4} />
      ))}
    </svg>
  );
}

/** Gain-reduction bar of the track compressor. */
function ReductionMeter({ trackId }: { trackId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      const r = Math.min(24, -gainReduction(trackId));
      if (ref.current) ref.current.style.width = `${(r / 24) * 100}%`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [trackId]);
  return (
    <div className="gr-meter" title="Gain reduction">
      <div ref={ref} />
    </div>
  );
}

/** EQ and compressor of one audio track. */
export function TrackProcessing({ track }: { track: Track }) {
  const { t } = useTranslation();
  const st = useEditor.getState;
  const eq = track.eq ?? defaultEq();
  const comp = track.comp ?? defaultComp();

  const update = (fn: (tr: Track) => void, live: boolean) => {
    const apply = (p: ReturnType<typeof st>["project"]) => {
      const tr = p.tracks.find((x) => x.id === track.id);
      if (tr) fn(tr);
    };
    if (live) st().editTransient(apply);
    else st().edit(apply);
  };
  const setEq = (fn: (e: TrackEq) => void, live = true) =>
    update((tr) => {
      tr.eq ??= defaultEq();
      fn(tr.eq);
    }, live);
  const setComp = (fn: (c: TrackComp) => void, live = true) =>
    update((tr) => {
      tr.comp ??= { ...defaultComp(), enabled: false };
      fn(tr.comp);
    }, live);
  const freq = { unit: "Hz", step: 2, decimals: 0 };
  const gain = { unit: "dB", step: 0.1, min: -18, max: 18, decimals: 1, defaultValue: 0 };

  return (
    <div className="processing">
      <section className="proc-block">
        <div className="section-head">
          <h3>
            {t("audio.eq")} · {track.name}
          </h3>
          <label className="toggle">
            <input type="checkbox" checked={!!track.eq?.enabled} onChange={(e) => setEq((x) => void (x.enabled = e.target.checked), false)} />
            <span>{t("audio.on")}</span>
          </label>
        </div>
        <EqGraph track={track} />
        <div className="eq-bands">
          <div className="band">
            <label className="toggle">
              <input type="checkbox" checked={eq.highPass.on} onChange={(e) => setEq((x) => void (x.highPass.on = e.target.checked), false)} />
              <span>{t("audio.highPass")}</span>
            </label>
            <NumberField label={t("audio.freq")} value={eq.highPass.freq} onChange={(v) => setEq((x) => void (x.highPass.freq = v))} min={20} max={1000} defaultValue={80} {...freq} />
          </div>
          <div className="band">
            <span className="band-name band-0">{t("audio.low")}</span>
            <NumberField label={t("audio.freq")} value={eq.low.freq} onChange={(v) => setEq((x) => void (x.low.freq = v))} min={30} max={1000} defaultValue={120} {...freq} />
            <NumberField label={t("audio.gain")} value={eq.low.gain} onChange={(v) => setEq((x) => void (x.low.gain = v))} {...gain} />
          </div>
          <div className="band">
            <span className="band-name band-1">{t("audio.mid")}</span>
            <NumberField label={t("audio.freq")} value={eq.mid.freq} onChange={(v) => setEq((x) => void (x.mid.freq = v))} min={100} max={10000} defaultValue={1000} {...freq} step={10} />
            <NumberField label={t("audio.gain")} value={eq.mid.gain} onChange={(v) => setEq((x) => void (x.mid.gain = v))} {...gain} />
            <NumberField label="Q" value={eq.mid.q} onChange={(v) => setEq((x) => void (x.mid.q = v))} step={0.01} min={0.2} max={10} decimals={2} defaultValue={1} />
          </div>
          <div className="band">
            <span className="band-name band-2">{t("audio.high")}</span>
            <NumberField label={t("audio.freq")} value={eq.high.freq} onChange={(v) => setEq((x) => void (x.high.freq = v))} min={1000} max={18000} defaultValue={8000} {...freq} step={20} />
            <NumberField label={t("audio.gain")} value={eq.high.gain} onChange={(v) => setEq((x) => void (x.high.gain = v))} {...gain} />
          </div>
        </div>
      </section>

      <section className="proc-block">
        <div className="section-head">
          <h3>{t("audio.compressor")}</h3>
          <label className="toggle">
            <input
              type="checkbox"
              checked={!!track.comp?.enabled}
              onChange={(e) =>
                update((tr) => {
                  tr.comp = { ...(tr.comp ?? defaultComp()), enabled: e.target.checked };
                }, false)
              }
            />
            <span>{t("audio.on")}</span>
          </label>
        </div>
        <NumberField label={t("audio.threshold")} value={comp.threshold} onChange={(v) => setComp((c) => void (c.threshold = v))} unit="dB" step={0.2} min={-60} max={0} decimals={1} defaultValue={-18} />
        <NumberField label={t("audio.ratio")} value={comp.ratio} onChange={(v) => setComp((c) => void (c.ratio = v))} unit=":1" step={0.05} min={1} max={20} decimals={1} defaultValue={3} />
        <NumberField label={t("audio.attack")} value={comp.attack} onChange={(v) => setComp((c) => void (c.attack = v))} unit="ms" step={0.5} min={0.1} max={500} decimals={1} defaultValue={10} />
        <NumberField label={t("audio.release")} value={comp.release} onChange={(v) => setComp((c) => void (c.release = v))} unit="ms" step={2} min={10} max={2000} decimals={0} defaultValue={200} />
        <NumberField label={t("audio.makeup")} value={comp.makeup} onChange={(v) => setComp((c) => void (c.makeup = v))} unit="dB" step={0.1} min={0} max={24} decimals={1} defaultValue={0} />
        <div className="gr-row">
          <span>{t("audio.reduction")}</span>
          <ReductionMeter trackId={track.id} />
        </div>
      </section>
      <section className="proc-block">
        <h3>{t("duck.title")}</h3>
        <DuckFields track={track} />
      </section>
    </div>
  );
}
