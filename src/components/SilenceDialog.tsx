import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { loadLevels } from "../engine/levels";
import {
  cutSpans,
  groupPauses,
  jointPauses,
  silenceGroups,
  silenceTracks,
} from "../model/silence";
import { autoThreshold, type SilenceOptions } from "../model/speech";
import { toSource } from "edit-shared/model/time";
import { useEditor } from "../store/editor";
import { Icon } from "edit-shared/Icon";
import { NumberField } from "./NumberField";

const STORE_KEY = "videoedit.silence";

interface Saved {
  minLength: number;
  margin: number;
  remove: boolean;
}

function loadSaved(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null");
    if (v && typeof v.minLength === "number")
      return {
        minLength: v.minLength,
        margin: v.margin ?? 0.15,
        remove: v.remove !== false,
      };
  } catch {
    // Remembering the settings is a convenience only.
  }
  return { minLength: 0.5, margin: 0.15, remove: true };
}

/** "Remove silence": finds the pauses in the selected clips' sound and cuts them out (or only cuts there). */
export function SilenceDialog() {
  const { t } = useTranslation();
  const ids = useEditor((s) => s.silenceFor);
  const project = useEditor((s) => s.project);
  const close = () => useEditor.getState().setSilenceFor(null);
  const groups = useMemo(
    () => (ids ? silenceGroups(project, ids) : []),
    [ids, project],
  );
  const [levels, setLevels] = useState<Map<string, Float32Array | null> | null>(
    null,
  );
  const [saved, setSaved] = useState(loadSaved);
  const [threshold, setThreshold] = useState<number | null>(null);

  // Measure the files, then suggest a threshold from the first one.
  useEffect(() => {
    if (!ids) return;
    setLevels(null);
    setThreshold(null);
    let live = true;
    const paths = [...new Set(groups.map((g) => g.path))];
    void Promise.all(
      paths.map(async (path) => [path, await loadLevels(path)] as const),
    ).then((pairs) => {
      if (!live) return;
      const m = new Map(pairs);
      setLevels(m);
      const g = groups.find((x) => m.get(x.path));
      if (g)
        setThreshold(
          autoThreshold(
            m.get(g.path)!,
            toSource(g.voice, g.voice.in),
            toSource(g.voice, g.voice.out),
          ),
        );
    });
    return () => void (live = false);
    // Measured once per opening; the groups are fixed while the dialog is open.
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ids) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids]);

  if (!ids) return null;
  const fps = project.settings.fps;
  const opts: SilenceOptions | null =
    threshold === null
      ? null
      : { threshold, minLength: saved.minLength, margin: saved.margin };
  const usable = groups.filter((g) => levels?.get(g.path));
  const spans =
    opts && levels
      ? jointPauses(
          usable,
          usable.map((g) => groupPauses(g, levels.get(g.path)!, opts, fps)),
        )
      : [];
  const total = spans.reduce((d, s) => d + s.to - s.from, 0);

  const update = (patch: Partial<Saved>) => {
    const next = { ...saved, ...patch };
    setSaved(next);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(next));
    } catch {
      // As above.
    }
  };

  const apply = () => {
    useEditor
      .getState()
      .edit((d) => cutSpans(d, spans, silenceTracks(d, usable), saved.remove));
    close();
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        className="modal silence-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="silence-title"
      >
        <div className="modal-head">
          <h2 id="silence-title">{t("silence.title")}</h2>
          <button
            className="icon-btn"
            onClick={close}
            aria-label={t("common.close")}
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="silence-body">
          <p className="field-hint">{t("silence.intro")}</p>
          {!groups.length ? (
            <p className="field-hint warn">{t("silence.noSound")}</p>
          ) : !levels ? (
            <p className="field-hint">{t("silence.measuring")}</p>
          ) : !usable.length ? (
            <p className="field-hint warn">{t("silence.failed")}</p>
          ) : (
            <>
              <NumberField
                label={t("silence.threshold")}
                value={threshold ?? -40}
                onChange={(v) => setThreshold(Math.round(v))}
                unit="dB"
                step={0.5}
                min={-80}
                max={-10}
                decimals={0}
              />
              <p className="field-hint">{t("silence.thresholdHint")}</p>
              <NumberField
                label={t("silence.minLength")}
                value={saved.minLength}
                onChange={(v) => update({ minLength: v })}
                unit="s"
                step={0.01}
                min={0.1}
                max={10}
                decimals={2}
                defaultValue={0.5}
              />
              <NumberField
                label={t("silence.margin")}
                value={saved.margin}
                onChange={(v) => update({ margin: v })}
                unit="s"
                step={0.01}
                min={0}
                max={1}
                decimals={2}
                defaultValue={0.15}
              />
              <p className="field-hint">{t("silence.marginHint")}</p>
              <div className="view-switch silence-mode" role="group">
                <button
                  className={saved.remove ? "active" : ""}
                  onClick={() => update({ remove: true })}
                >
                  {t("silence.remove")}
                </button>
                <button
                  className={!saved.remove ? "active" : ""}
                  onClick={() => update({ remove: false })}
                >
                  {t("silence.splitOnly")}
                </button>
              </div>
              <p className="silence-result">
                {spans.length
                  ? t(
                      saved.remove
                        ? "silence.resultRemove"
                        : "silence.resultSplit",
                      { n: spans.length, s: total.toFixed(1) },
                    )
                  : t("silence.none")}
              </p>
            </>
          )}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={close}>
            {t("common.cancel")}
          </button>
          <button
            className="btn primary"
            onClick={apply}
            disabled={!spans.length}
          >
            {t(saved.remove ? "silence.applyRemove" : "silence.applySplit")}
          </button>
        </div>
      </div>
    </div>
  );
}
