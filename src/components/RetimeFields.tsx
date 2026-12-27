import { useTranslation } from "react-i18next";
import { cmdFreezeFrame, cmdReverseClip } from "../lib/commands";
import { DEFAULT_RAMP, RAMP_KINDS, setSpeedRamp } from "edit-shared/model/retime";
import { expandLinked, findMedia } from "edit-shared/model/ops";
import { clipSpeed, timecode, toSource } from "edit-shared/model/time";
import type { Clip, RampKind } from "edit-shared/model/project";
import { useEditor } from "../store/editor";
import { NumberField } from "./NumberField";

/** Freeze frame, reverse and speed ramp of a video clip (Inspector). */
export function RetimeFields({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const project = useEditor((s) => s.project);
  const fps = project.settings.fps;
  const media = findMedia(project, clip.mediaId);
  if (!media || media.kind !== "video") return null;
  if (clip.hold !== undefined) return <p className="field-hint">{t("retime.frozen", { at: timecode(clip.hold, fps) })}</p>;
  const ramp = clip.ramp;
  const set = (kind: RampKind | "", patch: { fast?: number; slow?: number } = {}, live = false) => {
    const next = kind ? { ...DEFAULT_RAMP, ...ramp, ...patch, kind } : null;
    const apply = (d: typeof project) => setSpeedRamp(d, clip.id, next);
    if (live) useEditor.getState().editTransient(apply);
    else useEditor.getState().edit(apply);
  };
  const muted = [...expandLinked(project, [clip.id])].some((id) => project.clips.find((c) => c.id === id)?.rampMuted);
  const used = toSource(clip, clip.out);
  return (
    <>
      <div className="button-row">
        <button className="btn small" onClick={cmdFreezeFrame} title={t("retime.freezeHint")}>
          ❄ {t("retime.freeze")}
        </button>
        <button className="btn small" onClick={() => void cmdReverseClip(clip.id)} title={t("retime.reverseHint")}>
          ⏪ {t("retime.reverse")}
        </button>
      </div>
      <label className="field inline">
        <span>{t("retime.ramp")}</span>
        <select value={ramp?.kind ?? ""} onChange={(e) => set(e.target.value as RampKind | "")} title={t("retime.rampHint")}>
          <option value="">{t("retime.none")}</option>
          {RAMP_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`retime.kind.${k}`)}
            </option>
          ))}
        </select>
      </label>
      {ramp && (
        <>
          {ramp.kind !== "slowDown" && ramp.kind !== "slowMid" && (
            <NumberField label={t("retime.fast")} value={ramp.fast} onChange={(v) => set(ramp.kind, { fast: v }, true)} factor={100} unit="%" step={1} min={100} max={1000} decimals={0} defaultValue={DEFAULT_RAMP.fast} />
          )}
          {ramp.kind !== "speedUp" && ramp.kind !== "fastMid" && (
            <NumberField label={t("retime.slow")} value={ramp.slow} onChange={(v) => set(ramp.kind, { slow: v }, true)} factor={100} unit="%" step={1} min={10} max={100} decimals={0} defaultValue={DEFAULT_RAMP.slow} />
          )}
          <p className="field-hint">{t("retime.rampInfo", { avg: Math.round(clipSpeed(clip) * 100) })}</p>
          {used > media.duration + 0.05 && <p className="field-hint warn">{t("retime.pastEnd")}</p>}
          {muted && <p className="field-hint">{t("retime.audioOff")}</p>}
        </>
      )}
    </>
  );
}

const EDGES = ["left", "right", "top", "bottom"] as const;

/** Crop: how much of each edge of the picture is cut away. */
export function CropFields({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const crop = clip.crop ?? { left: 0, right: 0, top: 0, bottom: 0 };
  const set = (edge: (typeof EDGES)[number], v: number) =>
    useEditor.getState().editTransient((d) => {
      const c = d.clips.find((x) => x.id === clip.id);
      if (!c) return;
      const next = { ...crop, ...c.crop, [edge]: v };
      // The opposite edges never meet.
      const other = { left: "right", right: "left", top: "bottom", bottom: "top" } as const;
      next[edge] = Math.min(v, 0.99 - next[other[edge]]);
      c.crop = Object.values(next).some((x) => x > 0) ? next : undefined;
    });
  return (
    <div className="crop-fields">
      {EDGES.map((e) => (
        <NumberField key={e} label={t(`crop.${e}`)} value={crop[e]} onChange={(v) => set(e, v)} factor={100} unit="%" step={0.2} min={0} max={99} decimals={1} defaultValue={0} />
      ))}
    </div>
  );
}
