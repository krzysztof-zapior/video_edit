import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ColorWheel } from "../components/color/ColorWheel";
import { CurveEditor } from "../components/color/CurveEditor";
import { Scopes } from "../components/color/Scopes";
import { Icon } from "edit-shared/Icon";
import { NumberField } from "../components/NumberField";
import { AnimField } from "../components/Inspector";
import { LooksGallery } from "../components/color/LooksGallery";
import { cmdLookTransition } from "../lib/commands";
import { lookPath } from "edit-shared/model/looks";
import { ViewerSlot } from "../components/Viewer";
import { lutError, onLutChange } from "../engine/luts";
import { player } from "../engine/player";
import { basename, fileUrl } from "../lib/backend";
import { isNeutral, neutralGrade, type Grade } from "edit-shared/model/grade";
import { findClip, findMedia, findTrack, tracksOf } from "edit-shared/model/ops";
import { clipEnd, isGenerated } from "edit-shared/model/time";
import type { Clip, Project } from "edit-shared/model/project";
import { useEditor } from "../store/editor";

type CompareMode = "on" | "off" | "split";

/** Clip being graded: the selected video clip, else the top one under the playhead. */
function gradeTarget(p: Project, selection: string[], playhead: number): Clip | undefined {
  const isFootage = (c: Clip | undefined): c is Clip => !!c && !isGenerated(c) && findTrack(p, c.trackId)?.kind === "video";
  const selected = [...selection].reverse().map((id) => findClip(p, id)).find(isFootage);
  if (selected) return selected;
  for (const track of tracksOf(p, "video").reverse()) {
    const c = p.clips.find((x) => x.trackId === track.id && !isGenerated(x) && x.start <= playhead && clipEnd(x) > playhead);
    if (c) return c;
  }
  return undefined;
}

let gradeClipboard: Grade | null = null;

export function ColorPage() {
  const { t } = useTranslation();
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const playhead = useEditor((s) => s.playhead);
  const [compare, setCompare] = useState<CompareMode>("on");
  const [, setLutTick] = useState(0);
  const clip = gradeTarget(project, selection, playhead);
  const grade = clip?.grade ?? neutralGrade();
  const st = useEditor.getState;

  useEffect(() => {
    player.setGradeMode(compare);
    return () => player.setGradeMode("on");
  }, [compare]);
  useEffect(() => onLutChange(() => setLutTick((n) => n + 1)), []);

  /** Live change inside a gesture (wheels, sliders, curves). */
  const live = (fn: (g: Grade) => void) => {
    if (!clip) return;
    st().editTransient((p) => {
      const c = findClip(p, clip.id);
      if (!c) return;
      c.grade ??= neutralGrade();
      fn(c.grade);
    });
  };
  /** One-shot change: its own undo step. */
  const commit = (fn: (g: Grade) => void) => {
    st().beginGesture();
    live(fn);
    st().endGesture();
  };

  const footage = project.clips
    .filter((c) => !isGenerated(c) && findTrack(project, c.trackId)?.kind === "video")
    .sort((a, b) => a.start - b.start || tracksOf(project, "video").findIndex((x) => x.id === b.trackId) - tracksOf(project, "video").findIndex((x) => x.id === a.trackId));

  const loadLut = async () => {
    const path = await open({ filters: [{ name: "3D LUT (.cube)", extensions: ["cube"] }] });
    if (typeof path === "string") commit((g) => void (g.lut = { path, name: basename(path).replace(/\.cube$/i, ""), intensity: 1 }));
  };

  const pasteTo = (ids: string[]) => {
    if (!gradeClipboard) return;
    const set = new Set(ids);
    st().edit((p) => {
      for (const c of p.clips) if (set.has(c.id) && !isGenerated(c)) c.grade = structuredClone(gradeClipboard!);
    });
  };

  const sameFile = clip ? project.clips.filter((c) => c.mediaId === clip.mediaId && c.id !== clip.id && !isGenerated(c)).map((c) => c.id) : [];
  const lutProblem = grade.lut ? lutError(grade.lut.path) : undefined;

  return (
    <div className="color-page">
      <div className="color-top">
        <div className="color-viewer">
          <ViewerSlot />
          <div className="compare-bar">
            {(["on", "split", "off"] as CompareMode[]).map((m) => (
              <button key={m} className={compare === m ? "active" : ""} onClick={() => setCompare(m)}>
                {t(`color.compare.${m}`)}
              </button>
            ))}
          </div>
        </div>
        <Scopes />
      </div>

      <div className="clip-strip">
        {footage.length === 0 && <p className="hint">{t("color.noClips")}</p>}
        {footage.map((c) => {
          const m = findMedia(project, c.mediaId);
          return (
            <button
              key={c.id}
              className={`strip-clip ${clip?.id === c.id ? "active" : ""}`}
              onClick={() => {
                st().setSelection([c.id]);
                if (playhead < c.start || playhead >= clipEnd(c)) st().setPlayhead(c.start + (c.out - c.in) / 2);
              }}
              title={c.name}
            >
              <span className="strip-thumb" style={m?.thumbnail ? { backgroundImage: `url("${fileUrl(m.thumbnail)}")` } : undefined} />
              <span className="strip-name">{c.name}</span>
              {!isNeutral(c.grade) && <span className="strip-graded" title={t("color.graded")} />}
            </button>
          );
        })}
      </div>

      <div className="color-controls">
        {!clip ? (
          <p className="hint">{t("color.selectClip")}</p>
        ) : (
          <>
            <section className="panel color-panel wheels">
              <div className="panel-head">
                <h2>{t("color.primaries")}</h2>
                <span className="muted small">{clip.name}</span>
              </div>
              <div className="wheel-row">
                <ColorWheel label={t("color.lift")} value={grade.lift} masterMin={-0.5} masterMax={0.5} onChange={(w) => live((g) => void (g.lift = w))} />
                <ColorWheel label={t("color.gamma")} value={grade.gamma} masterMin={-0.6} masterMax={0.6} onChange={(w) => live((g) => void (g.gamma = w))} />
                <ColorWheel label={t("color.gain")} value={grade.gain} masterMin={-0.8} masterMax={1.5} onChange={(w) => live((g) => void (g.gain = w))} />
                <ColorWheel label={t("color.offset")} value={grade.offset} masterMin={-0.5} masterMax={0.5} onChange={(w) => live((g) => void (g.offset = w))} />
              </div>
            </section>

            <section className="panel color-panel adjust">
              <div className="panel-head">
                <h2>{t("color.adjust")}</h2>
              </div>
              <div className="adjust-body">
                <NumberField label={t("color.exposure")} value={grade.exposure} onChange={(v) => live((g) => void (g.exposure = v))} step={0.01} min={-4} max={4} decimals={2} unit="EV" defaultValue={0} />
                <NumberField label={t("color.contrast")} value={grade.contrast} onChange={(v) => live((g) => void (g.contrast = v))} factor={100} step={0.5} min={0} max={300} decimals={0} unit="%" defaultValue={1} />
                <NumberField label={t("color.pivot")} value={grade.pivot} onChange={(v) => live((g) => void (g.pivot = v))} step={0.002} min={0} max={1} decimals={3} defaultValue={0.435} />
                <NumberField label={t("color.saturation")} value={grade.saturation} onChange={(v) => live((g) => void (g.saturation = v))} factor={100} step={0.5} min={0} max={300} decimals={0} unit="%" defaultValue={1} />
                <NumberField label={t("color.temperature")} value={grade.temperature} onChange={(v) => live((g) => void (g.temperature = v))} step={0.5} min={-100} max={100} decimals={0} defaultValue={0} />
                <NumberField label={t("color.tint")} value={grade.tint} onChange={(v) => live((g) => void (g.tint = v))} step={0.5} min={-100} max={100} decimals={0} defaultValue={0} />

                <div className="lut-box">
                  <div className="section-head">
                    <h3>LUT</h3>
                    <button className="btn small" onClick={loadLut}>
                      <Icon name="folder" size={12} /> {t("color.loadLut")}
                    </button>
                  </div>
                  {grade.lut ? (
                    <>
                      <div className="lut-name">
                        <span title={grade.lut.path}>{grade.lut.name}</span>
                        <button className="icon-btn small" title={t("color.removeLut")} onClick={() => commit((g) => void (g.lut = null))}>
                          <Icon name="close" size={12} />
                        </button>
                      </div>
                      <AnimField clip={clip} prop="lut" label={t("color.lutMix")} factor={100} step={0.5} min={0} max={100} decimals={0} unit="%" defaultValue={1} />
                      <p className="field-hint">{t("color.lutKeyHint")}</p>
                      {lutProblem && <p className="field-hint warn">{lutProblem}</p>}
                    </>
                  ) : (
                    <p className="field-hint">{t("color.lutHint")}</p>
                  )}
                </div>
              </div>
            </section>

            <section className="panel color-panel curves">
              <div className="panel-head">
                <h2>{t("color.curves")}</h2>
              </div>
              <CurveEditor curves={grade.curves} onChange={(ch, pts) => live((g) => void (g.curves[ch] = pts))} />
            </section>

            <section className="panel color-panel actions">
              <div className="panel-head">
                <h2>{t("color.looks")}</h2>
              </div>
              <div className="looks-body">
                <LooksGallery
                  thumbnail={findMedia(project, clip.mediaId)?.thumbnail}
                  current={grade.lut?.path}
                  onPick={(id) => commit((g) => void (g.lut = { path: lookPath(id), name: t(`looks.${id}`), intensity: g.lut?.intensity || 1 }))}
                />
                <button
                  className="btn"
                  onClick={() => cmdLookTransition(clip.id, playhead)}
                  title={t("color.lookTransitionHint")}
                >
                  ⟷ {t("color.lookTransition")}
                </button>
              </div>
              <div className="grade-actions">
                <button className="btn" onClick={() => (gradeClipboard = structuredClone(grade))}>
                  {t("color.copy")}
                </button>
                <button className="btn" disabled={!gradeClipboard} onClick={() => pasteTo(selection.length ? selection : [clip.id])}>
                  {t("color.paste")}
                </button>
                <button className="btn" disabled={!sameFile.length} onClick={() => st().edit((p) => {
                  const g = findClip(p, clip.id)?.grade;
                  for (const c of p.clips) if (sameFile.includes(c.id)) c.grade = g ? structuredClone(g) : undefined;
                })}>
                  {t("color.applySameFile", { n: sameFile.length })}
                </button>
                <button className="btn danger" disabled={isNeutral(clip.grade)} onClick={() => st().edit((p) => void (findClip(p, clip.id)!.grade = undefined))}>
                  {t("color.reset")}
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
