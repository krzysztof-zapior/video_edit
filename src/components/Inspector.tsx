import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  animatedValue,
  EASINGS,
  KEN_BURNS_PRESETS,
  keyframeIndexAt,
  setAnimatedValue,
  sourceTimeOf,
  toggleKeyframe,
  type KenBurnsPreset,
} from "edit-shared/model/animation";
import { findClip, findMedia, findTrack, MAX_SPEED, MIN_SPEED, projectDuration, setClipSpeed } from "edit-shared/model/ops";
import { clipEnd, clipSpeed, formatBytes, formatDuration, isGenerated, timecode, toSource } from "edit-shared/model/time";
import type { AnimProp, Clip, Easing, KenBurns, MotionKind } from "edit-shared/model/project";
import { useEditor } from "../store/editor";
import { Icon } from "edit-shared/Icon";
import { NumberField } from "./NumberField";
import { ShapeInspector } from "./ShapeInspector";
import { TextInspector, TransitionSection } from "./TextInspector";
import { CommitInput, LabelSwatches } from "./ClipEditor";
import { cmdNormalize, cmdSetClipColor } from "../lib/commands";
import { useClipUpdate } from "./useClipUpdate";
import { Mixer, PanSlider } from "./audio/Mixer";
import { DenoiseField, DuckFields, PitchField } from "./audio/AudioCleanup";
import { CropFields, RetimeFields } from "./RetimeFields";
import { EffectsSection } from "./EffectsSection";
import { fromDb as dbToGain, isAudible, toDb as gainToDb } from "../model/audio";
import type { Track } from "edit-shared/model/project";

const MIN_DB = -60;
const toDb = (gain: number) => (gain <= 0 ? MIN_DB : Math.max(MIN_DB, 20 * Math.log10(gain)));
const fromDb = (db: number) => (db <= MIN_DB ? 0 : Math.pow(10, db / 20));

const MOTION_KINDS: MotionKind[] = ["slideLeft", "slideRight", "slideUp", "slideDown", "zoom"];
const DEFAULT_MOTION_SECONDS = 0.6;

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="info-row">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/** Time inside the clip used for keyframe edits: the playhead, clamped to the clip. */
function clipTime(c: Clip, playhead: number, fps: number) {
  return Math.min(Math.max(playhead, c.start), clipEnd(c) - 1 / fps);
}

interface AnimFieldProps {
  clip: Clip;
  prop: AnimProp;
  label: string;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  factor?: number;
  decimals?: number;
  defaultValue: number;
  /** Display mapping for non-linear units (dB). */
  toDisplay?: (v: number) => number;
  fromDisplay?: (v: number) => number;
}

/** Number field with keyframe toggle and previous/next keyframe navigation. */
export function AnimField({ clip, prop, label, toDisplay = (v) => v, fromDisplay = (v) => v, defaultValue, ...rest }: AnimFieldProps) {
  const { t } = useTranslation();
  const playhead = useEditor((s) => s.playhead);
  const fps = useEditor((s) => s.project.settings.fps);
  const setPlayhead = useEditor((s) => s.setPlayhead);
  const { live, commit } = useClipUpdate(clip.id);

  const inside = playhead >= clip.start && playhead < clipEnd(clip);
  const time = clipTime(clip, playhead, fps);
  const kfs = clip.keyframes?.[prop];
  const animated = !!kfs?.length;
  const onKey = keyframeIndexAt(kfs, sourceTimeOf(clip, time), fps) >= 0;
  const s = sourceTimeOf(clip, playhead);
  const toTimeline = (src: number) => clip.start + (src - clip.in);
  const prev = kfs?.filter((k) => k.t < s - 0.5 / fps && k.t >= clip.in).pop();
  const next = kfs?.find((k) => k.t > s + 0.5 / fps && k.t < clip.out);

  return (
    <NumberField
      label={label}
      value={toDisplay(animatedValue(clip, prop, time))}
      onChange={(v) => live((c) => setAnimatedValue(c, prop, fromDisplay(v), time, fps))}
      defaultValue={toDisplay(defaultValue)}
      disabled={animated && !inside}
      {...rest}
      extra={
        <div className={`kf-controls ${animated ? "animated" : ""}`}>
          <button className="kf-nav" disabled={!prev} onClick={() => prev && setPlayhead(toTimeline(prev.t))} title={t("inspector.prevKeyframe")}>
            ‹
          </button>
          <button
            className={`kf-toggle ${onKey ? "on" : ""}`}
            disabled={!inside}
            onClick={() => commit((c) => toggleKeyframe(c, prop, time, fps))}
            title={t(onKey ? "inspector.removeKeyframe" : "inspector.addKeyframe")}
            aria-pressed={onKey}
          >
            ◆
          </button>
          <button className="kf-nav" disabled={!next} onClick={() => next && setPlayhead(toTimeline(next.t))} title={t("inspector.nextKeyframe")}>
            ›
          </button>
        </div>
      }
    />
  );
}

/** Interpolation of keyframes at the playhead, for a group of properties. */
function EasingSelect({ clip, props }: { clip: Clip; props: AnimProp[] }) {
  const { t } = useTranslation();
  const playhead = useEditor((s) => s.playhead);
  const fps = useEditor((s) => s.project.settings.fps);
  const { commit } = useClipUpdate(clip.id);
  const s = sourceTimeOf(clip, clipTime(clip, playhead, fps));
  const here = props.flatMap((p) => {
    const kfs = clip.keyframes?.[p];
    const i = keyframeIndexAt(kfs, s, fps);
    return i >= 0 && kfs ? [kfs[i]] : [];
  });
  if (!here.length) return null;
  return (
    <label className="field inline">
      <span>{t("inspector.interpolation")}</span>
      <select
        value={here[0].ease}
        onChange={(e) =>
          commit((c) => {
            for (const p of props) {
              const kfs = c.keyframes?.[p];
              const i = keyframeIndexAt(kfs, s, fps);
              if (kfs && i >= 0) kfs[i].ease = e.target.value as Easing;
            }
          })
        }
      >
        {EASINGS.map((e) => (
          <option key={e} value={e}>
            {t(`easing.${e}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

function FadeFields({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const { live } = useClipUpdate(clip.id);
  const len = clip.out - clip.in;
  return (
    <>
      <NumberField
        label={t("inspector.fadeIn")}
        value={clip.fadeIn ?? 0}
        onChange={(v) => live((c) => void (c.fadeIn = Math.min(v, len - (c.fadeOut ?? 0)) || undefined))}
        unit="s"
        step={0.02}
        min={0}
        max={len}
        decimals={2}
        defaultValue={0}
      />
      <NumberField
        label={t("inspector.fadeOut")}
        value={clip.fadeOut ?? 0}
        onChange={(v) => live((c) => void (c.fadeOut = Math.min(v, len - (c.fadeIn ?? 0)) || undefined))}
        unit="s"
        step={0.02}
        min={0}
        max={len}
        decimals={2}
        defaultValue={0}
      />
    </>
  );
}

function MotionFields({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const { live, commit } = useClipUpdate(clip.id);
  const row = (which: "intro" | "outro") => {
    const m = clip[which];
    return (
      <div className="motion-row" key={which}>
        <label className="field inline">
          <span>{t(`inspector.${which}`)}</span>
          <select
            value={m?.kind ?? ""}
            onChange={(e) =>
              commit((c) => {
                const kind = e.target.value as MotionKind | "";
                c[which] = kind ? { kind, duration: c[which]?.duration ?? DEFAULT_MOTION_SECONDS } : undefined;
              })
            }
          >
            <option value="">{t("inspector.none")}</option>
            {MOTION_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`motion.${which}.${k}`)}
              </option>
            ))}
          </select>
        </label>
        {m && (
          <NumberField
            label={t("inspector.motionDuration")}
            value={m.duration}
            onChange={(v) => live((c) => void (c[which] && (c[which]!.duration = Math.max(1 / 30, v))))}
            unit="s"
            step={0.02}
            min={0.04}
            max={clip.out - clip.in}
            decimals={2}
            defaultValue={DEFAULT_MOTION_SECONDS}
          />
        )}
      </div>
    );
  };
  return (
    <>
      {row("intro")}
      {row("outro")}
    </>
  );
}

function matchPreset(kb: KenBurns | undefined): KenBurnsPreset | "custom" | "" {
  if (!kb) return "";
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  for (const [name, p] of Object.entries(KEN_BURNS_PRESETS)) {
    const eq = (x: typeof p.from, y: typeof p.from) =>
      same(x.scale, y.scale) && same(x.x, y.x) && same(x.y, y.y) && same(x.rotation ?? 0, y.rotation ?? 0);
    if (eq(p.from, kb.from) && eq(p.to, kb.to)) return name as KenBurnsPreset;
  }
  return "custom";
}

function KenBurnsFields({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const { live, commit } = useClipUpdate(clip.id);
  const kb = clip.kenBurns;
  const preset = matchPreset(kb);
  const angle = (end: "from" | "to") => (
    <NumberField
      label={t("inspector.rotation")}
      value={kb![end].rotation ?? 0}
      onChange={(v) => live((c) => void (c.kenBurns && (c.kenBurns[end].rotation = v || undefined)))}
      unit="°"
      step={0.2}
      min={-720}
      max={720}
      decimals={1}
      defaultValue={0}
    />
  );
  const pose = (end: "from" | "to", key: "scale" | "x" | "y", label: string) => (
    <NumberField
      label={label}
      value={kb![end][key]}
      onChange={(v) => live((c) => void (c.kenBurns && (c.kenBurns[end][key] = v)))}
      factor={100}
      unit="%"
      step={key === "scale" ? 0.5 : 0.2}
      min={key === "scale" ? 10 : -100}
      max={key === "scale" ? 500 : 100}
      decimals={1}
      defaultValue={key === "scale" ? 1 : 0}
    />
  );
  return (
    <>
      <label className="field inline">
        <span>{t("inspector.kbPreset")}</span>
        <select
          value={preset}
          onChange={(e) =>
            commit((c) => {
              const v = e.target.value as KenBurnsPreset | "custom" | "";
              if (!v) c.kenBurns = undefined;
              else if (v !== "custom") c.kenBurns = { ...structuredClone(KEN_BURNS_PRESETS[v]), ease: c.kenBurns?.ease ?? "linear" };
            })
          }
        >
          <option value="">{t("inspector.none")}</option>
          {Object.keys(KEN_BURNS_PRESETS).map((k) => (
            <option key={k} value={k}>
              {t(`kenBurns.${k}`)}
            </option>
          ))}
          {preset === "custom" && <option value="custom">{t("settings.custom")}</option>}
        </select>
      </label>
      {kb && (
        <>
          <label className="field inline">
            <span>{t("inspector.interpolation")}</span>
            <select value={kb.ease} onChange={(e) => commit((c) => void (c.kenBurns && (c.kenBurns.ease = e.target.value as Easing)))}>
              {EASINGS.filter((e) => e !== "hold").map((e) => (
                <option key={e} value={e}>
                  {t(`easing.${e}`)}
                </option>
              ))}
            </select>
          </label>
          <div className="kb-group">
            <span className="kb-head">{t("inspector.kbStart")}</span>
            {pose("from", "scale", t("inspector.zoom"))}
            {pose("from", "x", t("inspector.positionX"))}
            {pose("from", "y", t("inspector.positionY"))}
            {angle("from")}
          </div>
          <div className="kb-group">
            <span className="kb-head">{t("inspector.kbEnd")}</span>
            {pose("to", "scale", t("inspector.zoom"))}
            {pose("to", "x", t("inspector.positionX"))}
            {pose("to", "y", t("inspector.positionY"))}
            {angle("to")}
          </div>
          <button
            className="btn small"
            onClick={() => commit((c) => c.kenBurns && (c.kenBurns = { ...c.kenBurns, from: c.kenBurns.to, to: c.kenBurns.from }))}
          >
            <Icon name="redo" size={12} /> {t("inspector.kbSwap")}
          </button>
        </>
      )}
    </>
  );
}

const TRANSFORM_PROPS: AnimProp[] = ["scale", "x", "y", "rotation", "opacity"];

function ClipInspector({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const project = useEditor((s) => s.project);
  const { commit } = useClipUpdate(clip.id);
  const media = findMedia(project, clip.mediaId);
  const track = findTrack(project, clip.trackId);
  const fps = project.settings.fps;
  const hasKeys = TRANSFORM_PROPS.some((p) => clip.keyframes?.[p]?.length);

  return (
    <>
      <section className="inspector-section">
        <h3>{t("inspector.clip")}</h3>
        <label className="field inline">
          <span>{t("inspector.name")}</span>
          <CommitInput value={clip.name} onCommit={(name) => commit((c) => void (c.name = name.trim() || c.name))} />
        </label>
        <div className="field inline">
          <span>{t("notes.color")}</span>
          <LabelSwatches value={clip.color} onChange={(c) => cmdSetClipColor([clip.id], c)} />
        </div>
        {media && media.name !== clip.name && <Row label={t("inspector.file")} value={<span title={media.path}>{media.name}</span>} />}
        <Row label={t("inspector.track")} value={track?.name ?? "—"} />
        <Row label={t("inspector.start")} value={timecode(clip.start, fps)} />
        <Row label={t("inspector.duration")} value={timecode(clip.out - clip.in, fps)} />
        {media && media.kind !== "image" && (
          <>
            <Row label={t("inspector.sourceInOut")} value={`${timecode(toSource(clip, clip.in), fps)} – ${timecode(toSource(clip, clip.out), fps)}`} />
            {clip.hold === undefined && <NumberField
              label={t("inspector.speed")}
              value={clipSpeed(clip)}
              onChange={(v) => useEditor.getState().editTransient((d) => setClipSpeed(d, [clip.id], v))}
              factor={100}
              unit="%"
              step={0.5}
              min={MIN_SPEED * 100}
              max={MAX_SPEED * 100}
              decimals={0}
              defaultValue={1}
            />}
            {clip.hold === undefined && <div className="button-row speed-presets">
              {[0.5, 0.75, 1, 1.5, 2].map((v) => (
                <button
                  key={v}
                  className={`btn small ${Math.abs(clipSpeed(clip) - v) < 1e-6 ? "active" : ""}`}
                  onClick={() => useEditor.getState().edit((d) => setClipSpeed(d, [clip.id], v))}
                >
                  {v * 100}%
                </button>
              ))}
            </div>}
            {track?.kind === "video" && <RetimeFields clip={clip} />}
          </>
        )}
      </section>

      {clip.text && <TextInspector clip={clip} />}
      {clip.shape && <ShapeInspector clip={clip} />}
      <TransitionSection clip={clip} />

      {track?.kind === "video" && (
        <>
          <section className="inspector-section">
            <div className="section-head">
              <h3>{t("inspector.transform")}</h3>
              <button
                className="btn small"
                onClick={() =>
                  commit((c) => {
                    c.transform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, fit: c.transform.fit };
                    for (const p of TRANSFORM_PROPS) delete c.keyframes?.[p];
                    delete c.crop;
                  })
                }
              >
                {t("inspector.reset")}
              </button>
            </div>
            {!isGenerated(clip) && <label className="field inline">
              <span>{t("inspector.scaling")}</span>
              <select value={clip.transform.fit ?? "fit"} onChange={(e) => commit((c) => void (c.transform.fit = e.target.value as "fit" | "fill"))}>
                <option value="fit">{t("inspector.scalingFit")}</option>
                <option value="fill">{t("inspector.scalingFill")}</option>
              </select>
            </label>}
            <AnimField clip={clip} prop="scale" label={t("inspector.zoom")} factor={100} unit="%" step={0.5} min={1} max={1000} defaultValue={1} />
            <AnimField clip={clip} prop="x" label={t("inspector.positionX")} unit="px" step={1} decimals={0} defaultValue={0} />
            <AnimField clip={clip} prop="y" label={t("inspector.positionY")} unit="px" step={1} decimals={0} defaultValue={0} />
            <AnimField clip={clip} prop="rotation" label={t("inspector.rotation")} unit="°" step={0.5} defaultValue={0} />
            {!isGenerated(clip) && <CropFields clip={clip} />}
            <AnimField clip={clip} prop="opacity" label={t("inspector.opacity")} factor={100} unit="%" step={0.5} min={0} max={100} defaultValue={1} />
            {hasKeys && <EasingSelect clip={clip} props={TRANSFORM_PROPS} />}
          </section>

          <section className="inspector-section">
            <h3>{t("inspector.fades")}</h3>
            <FadeFields clip={clip} />
          </section>

          <EffectsSection clip={clip} />

          <section className="inspector-section">
            <h3>{t("inspector.motion")}</h3>
            <MotionFields clip={clip} />
          </section>

          <section className="inspector-section">
            <h3>{t("inspector.kenBurns")}</h3>
            <KenBurnsFields clip={clip} />
          </section>
        </>
      )}

      {track?.kind === "audio" && <AudioSection clip={clip} />}

      {media && (
        <section className="inspector-section">
          <h3>{t("inspector.source")}</h3>
          <Row label={t("inspector.file")} value={<span title={media.path}>{media.name}</span>} />
          {media.width > 0 && <Row label={t("inspector.resolution")} value={`${media.width}×${media.height}`} />}
          {media.fps > 0 && <Row label={t("inspector.frameRate")} value={`${media.fps.toFixed(3).replace(/\.?0+$/, "")} fps`} />}
          {media.videoCodec && <Row label={t("inspector.videoCodec")} value={media.videoCodec} />}
          {media.audioCodec && <Row label={t("inspector.audioCodec")} value={media.audioCodec} />}
        </section>
      )}
    </>
  );
}

/** The clip's track: volume, pan, mute and solo, right where the clip is edited. */
function TrackAudio({ trackId }: { trackId: string }) {
  const { t } = useTranslation();
  const track = useEditor((s) => findTrack(s.project, trackId));
  const audible = useEditor((s) => (track ? isAudible(s.project, track) : true));
  if (!track || track.kind !== "audio") return null;
  const st = useEditor.getState;
  const set = (fn: (tr: Track) => void, live = false) => {
    const apply = (p: Parameters<Parameters<ReturnType<typeof st>["edit"]>[0]>[0]) => {
      const tr = p.tracks.find((x) => x.id === trackId);
      if (tr) fn(tr);
    };
    if (live) st().editTransient(apply);
    else st().edit(apply);
  };
  return (
    <div className="sub-fields track-audio">
      <span className="sub-title">
        {t("inspector.trackAudio", { name: track.name })}
        {!audible && <em className="field-hint"> · {t("inspector.trackSilent")}</em>}
      </span>
      <NumberField
        label={t("inspector.volume")}
        value={Math.max(MIN_DB, gainToDb(track.volume))}
        onChange={(v) => set((tr) => void (tr.volume = dbToGain(v)), true)}
        unit="dB"
        step={0.2}
        min={MIN_DB}
        max={12}
        decimals={1}
        defaultValue={0}
      />
      <PanSlider value={track.pan ?? 0} onChange={(v, live) => set((tr) => void (tr.pan = v), live)} />
      <div className="button-row">
        <button className={`ms ${track.muted ? "mute-on" : ""}`} onClick={() => set((tr) => void (tr.muted = !tr.muted))} title={t("timeline.mute")}>
          M
        </button>
        <button className={`ms ${track.solo ? "solo-on" : ""}`} onClick={() => set((tr) => void (tr.solo = !tr.solo || undefined))} title={t("audio.solo")}>
          S
        </button>
      </div>
      <DuckFields track={track} />
    </div>
  );
}

function AudioSection({ clip, title }: { clip: Clip; title?: string }) {
  const { t } = useTranslation();
  const { live, commit } = useClipUpdate(clip.id);
  return (
    <section className="inspector-section">
      <h3>{title ?? t("inspector.audio")}</h3>
      <AnimField
        clip={clip}
        prop="volume"
        label={t("inspector.volume")}
        unit="dB"
        step={0.2}
        min={MIN_DB}
        max={24}
        defaultValue={1}
        toDisplay={toDb}
        fromDisplay={fromDb}
      />
      {clip.keyframes?.volume?.length ? <EasingSelect clip={clip} props={["volume"]} /> : null}
      <div className="field inline">
        <span>{t("inspector.pan")}</span>
        <PanSlider value={clip.pan ?? 0} onChange={(v, l) => (l ? live : commit)((c) => void (c.pan = Math.abs(v) < 0.005 ? undefined : v))} />
      </div>
      <FadeFields clip={clip} />
      <div className="button-row">
        <button className="btn small" onClick={() => void cmdNormalize([clip.id])} title={t("audio.normalizeHint")}>
          {t("audio.normalize")}
        </button>
        <button className="btn small" onClick={() => useEditor.getState().setSilenceFor([clip.id])} title={t("silence.intro")}>
          {t("silence.menu")}
        </button>
      </div>
      <DenoiseField clip={clip} />
      <PitchField clip={clip} />
      <TrackAudio trackId={clip.trackId} />
    </section>
  );
}

function ProjectInspector() {
  const { t } = useTranslation();
  const project = useEditor((s) => s.project);
  const media = useEditor((s) => s.project.media.find((m) => m.id === s.selectedMediaId));
  return (
    <>
      <section className="inspector-section">
        <h3>{t("inspector.project")}</h3>
        <Row label={t("inspector.resolution")} value={`${project.settings.width}×${project.settings.height}`} />
        <Row label={t("inspector.frameRate")} value={`${project.settings.fps} fps`} />
        <Row label={t("inspector.duration")} value={timecode(projectDuration(project), project.settings.fps)} />
        <Row label={t("inspector.clips")} value={project.clips.length} />
      </section>
      {media && (
        <section className="inspector-section">
          <h3>{t("inspector.selectedMedia")}</h3>
          <Row label={t("inspector.file")} value={<span title={media.path}>{media.name}</span>} />
          <Row label={t("inspector.type")} value={t(`media.kind.${media.kind}`)} />
          {media.kind !== "image" && <Row label={t("inspector.duration")} value={formatDuration(media.duration)} />}
          {media.width > 0 && <Row label={t("inspector.resolution")} value={`${media.width}×${media.height}`} />}
          {media.fps > 0 && <Row label={t("inspector.frameRate")} value={`${media.fps.toFixed(3).replace(/\.?0+$/, "")} fps`} />}
          {media.videoCodec && <Row label={t("inspector.videoCodec")} value={media.videoCodec} />}
          {media.audioCodec && <Row label={t("inspector.audioCodec")} value={media.audioCodec} />}
          <Row label={t("inspector.size")} value={formatBytes(media.size)} />
          {media.playbackPath && <Row label={t("inspector.optimized")} value={t("common.yes")} />}
        </section>
      )}
      <p className="hint">{t("inspector.selectHint")}</p>
    </>
  );
}

const TAB_KEY = "videoedit.inspectorTab";

/** Edit page's right panel: the Inspector, or the audio mixer next to the timeline. */
export function Inspector({ withMixer = false }: { withMixer?: boolean }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"inspector" | "mixer">(() => {
    try {
      return withMixer && localStorage.getItem(TAB_KEY) === "mixer" ? "mixer" : "inspector";
    } catch {
      return "inspector";
    }
  });
  const choose = (next: "inspector" | "mixer") => {
    setTab(next);
    try {
      localStorage.setItem(TAB_KEY, next);
    } catch {
      // Remembered for this session only.
    }
  };
  const selectedTrack = useEditor((s) => {
    const id = s.selection[s.selection.length - 1];
    const c = id ? findClip(s.project, id) : undefined;
    return c && findTrack(s.project, c.trackId)?.kind === "audio" ? c.trackId : null;
  });
  const [mixerTrack, setMixerTrack] = useState<string | null>(null);
  const clip = useEditor((s) => {
    const id = s.selection[s.selection.length - 1];
    if (!id) return undefined;
    // Prefer the video side of a linked pair: it carries the transform.
    const c = findClip(s.project, id);
    if (!c?.linkId) return c;
    const partners = s.project.clips.filter((x) => x.linkId === c.linkId && s.selection.includes(x.id));
    return partners.find((x) => findTrack(s.project, x.trackId)?.kind === "video") ?? c;
  });
  const linkedAudio = useEditor((s) =>
    clip?.linkId
      ? s.project.clips.find((x) => x.linkId === clip.linkId && x.id !== clip.id && findTrack(s.project, x.trackId)?.kind === "audio")
      : undefined,
  );
  return (
    <section className="panel inspector">
      <div className="panel-head">
        {withMixer ? (
          <div className="panel-tabs">
            <button className={tab === "inspector" ? "active" : ""} onClick={() => choose("inspector")}>
              {t("inspector.title")}
            </button>
            <button className={tab === "mixer" ? "active" : ""} onClick={() => choose("mixer")}>
              {t("audio.mixer")}
            </button>
          </div>
        ) : (
          <h2>{t("inspector.title")}</h2>
        )}
      </div>
      {tab === "mixer" && withMixer ? (
        <div className="inspector-mixer">
          <Mixer selectedTrack={mixerTrack ?? selectedTrack} onSelect={setMixerTrack} />
        </div>
      ) : (
      <div className="inspector-body">
        {clip ? (
          <>
            <ClipInspector clip={clip} />
            {linkedAudio && <AudioSection clip={linkedAudio} title={t("inspector.linkedAudio")} />}
          </>
        ) : (
          <ProjectInspector />
        )}
      </div>
      )}
    </section>
  );
}
