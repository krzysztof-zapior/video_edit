import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { duckSpansFor, levelsOf, levelsVersion, onLevels } from "../../engine/levels";
import { DEFAULT_DUCK_DEPTH } from "../../model/duck";
import { findMedia } from "edit-shared/model/ops";
import type { Clip, DenoiseLevel, Project, Track } from "edit-shared/model/project";
import { useEditor } from "../../store/editor";
import { NumberField } from "../NumberField";
import { Toggle } from "../TextInspector";
import { useClipUpdate } from "../useClipUpdate";

const LEVELS: DenoiseLevel[] = ["light", "medium", "strong"];

/** Re-renders when loudness readings of some file arrive. */
const useLevels = () => useSyncExternalStore(onLevels, levelsVersion);

/** Noise reduction of a clip's sound: off, light, medium or strong. */
export function DenoiseField({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  useLevels();
  const { commit } = useClipUpdate(clip.id);
  const path = useEditor((s) => findMedia(s.project, clip.mediaId)?.path);
  const measuring = !!clip.denoise && !!path && levelsOf(path) === undefined;
  return (
    <>
      <label className="field inline">
        <span>{t("denoise.label")}</span>
        <select value={clip.denoise ?? ""} onChange={(e) => commit((c) => void (c.denoise = (e.target.value || undefined) as DenoiseLevel | undefined))} title={t("denoise.hint")}>
          <option value="">{t("denoise.off")}</option>
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {t(`denoise.${l}`)}
            </option>
          ))}
        </select>
      </label>
      {measuring && <p className="field-hint">{t("denoise.measuring")}</p>}
    </>
  );
}

/** Ducking of a track: quieter while someone speaks on the other (or a chosen) track. */
export function DuckFields({ track }: { track: Track }) {
  const { t } = useTranslation();
  useLevels();
  const project = useEditor((s) => s.project);
  const others = project.tracks.filter((x) => x.kind === "audio" && x.id !== track.id);
  const set = (fn: (tr: Track) => void, live = false) => {
    const apply = (p: Project) => {
      const tr = p.tracks.find((x) => x.id === track.id);
      if (tr) fn(tr);
    };
    if (live) useEditor.getState().editTransient(apply);
    else useEditor.getState().edit(apply);
  };
  const d = track.duck;
  const measuring = !!d && duckSpansFor(project, track) === null;
  return (
    <div className="duck-fields">
      <Toggle label={t("duck.label")} on={!!d} onChange={(on) => set((tr) => void (tr.duck = on ? { depth: DEFAULT_DUCK_DEPTH } : undefined))} />
      {d && (
        <>
          <NumberField label={t("duck.depth")} value={d.depth} onChange={(v) => set((tr) => void (tr.duck && (tr.duck.depth = v)), true)} unit="dB" step={0.2} min={-40} max={-1} decimals={1} defaultValue={DEFAULT_DUCK_DEPTH} />
          <label className="field inline">
            <span>{t("duck.under")}</span>
            <select value={d.under ?? ""} onChange={(e) => set((tr) => void (tr.duck && (tr.duck.under = e.target.value || undefined)))}>
              <option value="">{t("duck.allOthers")}</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <p className="field-hint">{t(measuring ? "duck.measuring" : "duck.hint")}</p>
        </>
      )}
    </div>
  );
}

const PITCH_STEPS = [-12, -5, 0, 5, 12];

/** Pitch shift of a clip's sound in semitones, its length unchanged; optionally keeping the voice's character. */
export function PitchField({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const { live, commit } = useClipUpdate(clip.id);
  const pitch = clip.pitch ?? 0;
  const set = (v: number, l = false) => (l ? live : commit)((c) => void (c.pitch = Math.abs(v) < 0.05 ? undefined : Math.round(v * 10) / 10));
  return (
    <>
      <NumberField label={t("pitch.label")} value={pitch} onChange={(v) => set(v, true)} unit={t("pitch.unit")} step={0.1} min={-12} max={12} decimals={1} defaultValue={0} />
      <div className="button-row speed-presets">
        {PITCH_STEPS.map((v) => (
          <button key={v} className={`btn small ${Math.abs(pitch - v) < 0.05 ? "active" : ""}`} onClick={() => set(v)} title={t("pitch.hint")}>
            {v > 0 ? `+${v}` : v}
          </button>
        ))}
      </div>
      {pitch !== 0 && <Toggle label={t("pitch.formant")} on={!!clip.formant} onChange={(on) => commit((c) => void (c.formant = on || undefined))} />}
      {pitch !== 0 && <p className="field-hint">{t(clip.formant ? "pitch.formantOn" : "pitch.formantOff")}</p>}
    </>
  );
}
