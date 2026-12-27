import { useTranslation } from "react-i18next";
import { addEffect, EFFECT_KINDS, isMoment } from "edit-shared/model/effects";
import { timecode } from "edit-shared/model/time";
import type { Clip, ClipEffect, EffectKind } from "edit-shared/model/project";
import { useEditor } from "../store/editor";
import { NumberField } from "./NumberField";
import { Toggle } from "./TextInspector";

/** A clip's effects: strength, timing, and adding or removing them (Inspector). */
export function EffectsSection({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const fps = useEditor((s) => s.project.settings.fps);
  const effects = clip.effects ?? [];
  const change = (id: string, fn: (e: ClipEffect) => void, live = false) => {
    const apply = (d: Parameters<Parameters<ReturnType<typeof useEditor.getState>["edit"]>[0]>[0]) => {
      const e = d.clips.find((c) => c.id === clip.id)?.effects?.find((x) => x.id === id);
      if (e) fn(e);
    };
    if (live) useEditor.getState().editTransient(apply);
    else useEditor.getState().edit(apply);
  };
  const remove = (id: string) =>
    useEditor.getState().edit((d) => {
      const c = d.clips.find((x) => x.id === clip.id);
      if (!c?.effects) return;
      c.effects = c.effects.filter((e) => e.id !== id);
      if (!c.effects.length) delete c.effects;
    });
  const add = (kind: EffectKind) => useEditor.getState().edit((d) => void addEffect(d, clip.id, kind, useEditor.getState().playhead));
  // Moments are shown on the timeline at their start (clip time → timeline).
  const at = (e: ClipEffect) => clip.start + (e.at - clip.in);

  return (
    <section className="inspector-section">
      <h3>{t("effects.title")}</h3>
      {effects.map((e) => (
        <div key={e.id} className="effect-row">
          <div className="section-head">
            <span className="effect-name">{t(`effects.kind.${e.kind}`)}</span>
            {isMoment(e.kind) && (
              <button className="btn small" onClick={() => useEditor.getState().setPlayhead(at(e))} title={t("effects.goHint")}>
                {timecode(at(e), fps)}
              </button>
            )}
            <button className="icon-btn small" onClick={() => remove(e.id)} title={t("effects.remove")} aria-label={t("effects.remove")}>
              ✕
            </button>
          </div>
          <NumberField label={t("effects.amount")} value={e.amount} onChange={(v) => change(e.id, (x) => void (x.amount = v), true)} factor={100} unit="%" step={1} min={1} max={100} decimals={0} />
          {isMoment(e.kind) && (
            <>
              <NumberField label={t("effects.duration")} value={e.duration} onChange={(v) => change(e.id, (x) => void (x.duration = v), true)} unit="s" step={0.01} min={0.03} max={10} decimals={2} />
              <button
                className="btn small"
                onClick={() => change(e.id, (x) => void (x.at = clip.in + Math.min(Math.max(0, useEditor.getState().playhead - clip.start), clip.out - clip.in)))}
                title={t("effects.moveHint")}
              >
                {t("effects.move")}
              </button>
            </>
          )}
          {e.kind === "punch" && <Toggle label={t("effects.bounce")} on={!!e.bounce} onChange={(on) => change(e.id, (x) => void (x.bounce = on || undefined))} />}
        </div>
      ))}
      <label className="field inline">
        <span>{t("effects.add")}</span>
        <select value="" onChange={(e) => e.target.value && add(e.target.value as EffectKind)}>
          <option value="">…</option>
          {EFFECT_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`effects.kind.${k}`)}
            </option>
          ))}
        </select>
      </label>
      <p className="field-hint">{t("effects.hint")}</p>
    </section>
  );
}
