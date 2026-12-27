import { useTranslation } from "react-i18next";
import { formatColor, parseColor } from "edit-shared/color";
import { remapSpans } from "edit-shared/model/textSpans";
import { handles, nextAbutting, setTransition, transitionWindow } from "edit-shared/model/transitions";
import { TEXT_ANIMATIONS, TRANSITION_KINDS, type Clip, type TextAnimation, type TextStyle, type TransitionKind } from "edit-shared/model/project";
import { useEditor } from "../store/editor";
import { Icon } from "edit-shared/Icon";
import { FontPicker } from "edit-shared/FontPicker";
import { NumberField } from "./NumberField";
import { RichTextEditor } from "./RichTextEditor";
import { useClipUpdate } from "./useClipUpdate";

const WEIGHTS = [300, 400, 500, 600, 700, 800, 900];

/** Colour swatch plus opacity, stored as one CSS colour. */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (css: string, live: boolean) => void }) {
  const c = parseColor(value);
  return (
    <div className="color-field">
      <span className="color-label">{label}</span>
      <input type="color" value={c.hex} onChange={(e) => onChange(formatColor({ ...c, hex: e.target.value }), false)} aria-label={label} />
      <NumberField
        label="α"
        value={c.alpha}
        onChange={(a) => onChange(formatColor({ ...c, alpha: a }), true)}
        factor={100}
        unit="%"
        step={0.5}
        min={0}
        max={100}
        decimals={0}
        defaultValue={1}
      />
    </div>
  );
}


export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** Warns that the clip also has an intro/outro motion (a separate setting further down), with a way to drop it. */
export function MotionNote({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const { commit } = useClipUpdate(clip.id);
  if (!clip.intro && !clip.outro) return null;
  const names = [
    clip.intro && t(`motion.intro.${clip.intro.kind}`),
    clip.outro && t(`motion.outro.${clip.outro.kind}`),
  ].filter(Boolean);
  return (
    <div className="field-hint warn motion-note">
      {t("inspector.motionNote", { what: names.join(", ") })}{" "}
      <button
        className="btn small"
        onClick={() =>
          commit((c) => {
            delete c.intro;
            delete c.outro;
          })
        }
      >
        {t("inspector.motionClear")}
      </button>
    </div>
  );
}

export function TextInspector({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const { live, commit } = useClipUpdate(clip.id);
  const s = clip.text!;
  const set = (patch: Partial<TextStyle>, continuous = false) =>
    (continuous ? live : commit)((c) => {
      if (!c.text) return;
      // Styled parts follow their characters when the text is edited.
      if (patch.content !== undefined) c.text.spans = remapSpans(c.text, patch.content);
      Object.assign(c.text, patch);
      if (patch.content !== undefined) c.name = patch.content.split("\n")[0].trim() || t("titles.title");
    });
  const { width: W, height: H } = useEditor((st) => st.project.settings);
  /** Text+ editor changes: content and spans together, keeping the clip name in step. */
  const richApply = (apply: typeof live) => (fn: (tx: TextStyle) => void) =>
    apply((c) => {
      if (!c.text) return;
      fn(c.text);
      c.name = c.text.content.split("\n")[0].trim() || t("titles.title");
    });
  /** Ctrl+B / Ctrl+I / Ctrl+U on a plain title style the whole title. */
  const plainKeys = (e: React.KeyboardEvent) => {
    if (!e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const patch = k === "b" ? { weight: s.weight >= 700 ? 400 : 700 } : k === "i" ? { italic: !s.italic } : k === "u" ? { underline: !s.underline } : null;
    if (!patch) return;
    e.preventDefault();
    set(patch, true);
  };

  return (
    <>
      <section className="inspector-section">
        <h3>
          {t("text.title")}
          {s.rich && <span className="text-plus-badge">Text+</span>}
        </h3>
        {s.rich ? (
          <RichTextEditor s={s} live={richApply(live)} commit={richApply(commit)} />
        ) : (
          <>
            <textarea
              className="text-content"
              value={s.content}
              rows={3}
              spellCheck={false}
              onKeyDown={plainKeys}
              onFocus={() => useEditor.getState().beginGesture()}
              onBlur={() => useEditor.getState().endGesture()}
              onChange={(e) => set({ content: e.target.value }, true)}
            />
            <button className="btn small" onClick={() => set({ rich: true })} title={t("text.plus.toPlusHint")}>
              {t("text.plus.toPlus")}
            </button>
          </>
        )}
      </section>

      {s.rich && (
        <section className="inspector-section">
          <h3>{t("text.plus.title")}</h3>
          <Toggle
            label={t("text.plus.glow")}
            on={!!s.glow}
            onChange={(v) => set({ glow: v ? { color: "#ffd34d", radius: Math.round(s.size * 0.3), strength: 2 } : null })}
          />
          {s.glow && (
            <div className="sub-fields">
              <ColorField label={t("text.color")} value={s.glow.color} onChange={(css, l) => set({ glow: { ...s.glow!, color: css } }, l)} />
              <NumberField label={t("text.plus.glowRadius")} value={s.glow.radius} onChange={(v) => set({ glow: { ...s.glow!, radius: v } }, true)} unit="px" step={0.5} min={0} max={500} decimals={0} />
              <NumberField label={t("text.plus.glowStrength")} value={s.glow.strength} onChange={(v) => set({ glow: { ...s.glow!, strength: v } }, true)} unit="×" step={0.02} min={0} max={4} decimals={1} defaultValue={2} />
              <NumberField label={t("text.plus.glowDelay")} value={s.glow.delay ?? 0} onChange={(v) => set({ glow: { ...s.glow!, delay: v } }, true)} unit="s" step={0.02} min={0} max={600} decimals={2} defaultValue={0} />
              <NumberField label={t("text.plus.glowRise")} value={s.glow.rise ?? 0} onChange={(v) => set({ glow: { ...s.glow!, rise: v } }, true)} unit="s" step={0.02} min={0} max={60} decimals={2} defaultValue={0} />
              <Toggle label={t("text.plus.glowPulse")} on={!!s.glow.pulse} onChange={(v) => set({ glow: { ...s.glow!, pulse: v || undefined } })} />
              <p className="field-hint">{t("text.plus.glowHint")}</p>
            </div>
          )}
          <button
            className="btn small"
            onClick={() =>
              commit((c) => {
                if (!c.text) return;
                c.text.rich = undefined;
                c.text.spans = undefined;
                c.text.glow = undefined;
              })
            }
          >
            {t("text.plus.toPlain")}
          </button>
        </section>
      )}

      <section className="inspector-section">
        <h3>{t("text.font")}</h3>
        <label className="field inline">
          <span>{t("text.family")}</span>
          <FontPicker label={t("text.family")} value={s.font} onChange={(f) => set({ font: f })} />
        </label>
        <NumberField label={t("text.size")} value={s.size} onChange={(v) => set({ size: v }, true)} unit="px" step={0.5} min={4} max={2000} decimals={0} defaultValue={96} />
        <label className="field inline">
          <span>{t("text.weight")}</span>
          <select value={s.weight} onChange={(e) => set({ weight: Number(e.target.value) })}>
            {WEIGHTS.map((w) => (
              <option key={w} value={w}>
                {t(`text.weights.${w}`)}
              </option>
            ))}
          </select>
        </label>
        <div className="button-row">
          <button className={`fmt-btn ${s.weight >= 700 ? "active" : ""}`} onClick={() => set({ weight: s.weight >= 700 ? 400 : 700 })} title={t("text.bold")}>
            <b>B</b>
          </button>
          <button className={`fmt-btn ${s.italic ? "active" : ""}`} onClick={() => set({ italic: !s.italic })} title={t("text.italic")}>
            <i>I</i>
          </button>
          <button className={`fmt-btn ${s.underline ? "active" : ""}`} onClick={() => set({ underline: !s.underline || undefined })} title={t("text.underline")}>
            <u>U</u>
          </button>
          <span className="sep" />
          {(["left", "center", "right"] as const).map((a) => (
            <button key={a} className={`fmt-btn ${s.align === a ? "active" : ""}`} onClick={() => set({ align: a })} title={t(`text.align.${a}`)}>
              <Icon name={`align${a[0].toUpperCase()}${a.slice(1)}` as "alignLeft"} size={14} />
            </button>
          ))}
        </div>
        <div className="button-row">
          <span className="row-label">{t("text.centerOnScreen")}</span>
          <button className="btn small" onClick={() => commit((c) => void (c.transform.x = 0))} title={t("text.centerH")}>
            ↔
          </button>
          <button className="btn small" onClick={() => commit((c) => void (c.transform.y = 0))} title={t("text.centerV")}>
            ↕
          </button>
          <button
            className="btn small"
            onClick={() =>
              commit((c) => {
                c.transform.x = 0;
                c.transform.y = 0;
              })
            }
          >
            {t("text.centerBoth")}
          </button>
        </div>
        <NumberField label={t("text.letterSpacing")} value={s.letterSpacing} onChange={(v) => set({ letterSpacing: v }, true)} unit="px" step={0.2} min={-50} max={400} decimals={1} defaultValue={0} />
        <NumberField label={t("text.lineHeight")} value={s.lineHeight} onChange={(v) => set({ lineHeight: v }, true)} unit="×" step={0.01} min={0.5} max={4} decimals={2} defaultValue={1.2} />
        <Toggle label={t("text.wrap")} on={!!s.wrap} onChange={(v) => set({ wrap: v ? Math.round(W * 0.8) : null })} />
        <Toggle
          label={t("text.roll")}
          on={!!s.roll}
          onChange={(v) =>
            commit((c) => {
              if (!c.text) return;
              c.text.roll = v || undefined;
              // Old-style credits scrolled with Y keyframes; they would fight the roll.
              if (v && c.keyframes?.y) {
                delete c.keyframes.y;
                c.transform.y = 0;
              }
            })
          }
        />
        {s.wrap ? (
          <NumberField
            label={t("text.wrapWidth")}
            value={s.wrap / W}
            onChange={(v) => set({ wrap: Math.max(1, Math.round(v * W)) }, true)}
            factor={100}
            unit="%"
            step={0.5}
            min={5}
            max={300}
            decimals={0}
            defaultValue={0.8}
          />
        ) : null}
      </section>

      <section className="inspector-section">
        <h3>{t("text.appearance")}</h3>
        <ColorField label={t("text.color")} value={s.color} onChange={(css, l) => set({ color: css }, l)} />

        <Toggle label={t("text.outline")} on={!!s.stroke} onChange={(v) => set({ stroke: v ? { color: "#000000", width: Math.max(2, s.size * 0.06) } : null })} />
        {s.stroke && (
          <div className="sub-fields">
            <ColorField label={t("text.color")} value={s.stroke.color} onChange={(css, l) => set({ stroke: { ...s.stroke!, color: css } }, l)} />
            <NumberField label={t("text.width")} value={s.stroke.width} onChange={(v) => set({ stroke: { ...s.stroke!, width: v } }, true)} unit="px" step={0.2} min={0} max={200} decimals={1} />
          </div>
        )}

        <Toggle label={t("text.shadow")} on={!!s.shadow} onChange={(v) => set({ shadow: v ? { color: "rgba(0,0,0,0.6)", blur: 12, x: 0, y: 4 } : null })} />
        {s.shadow && (
          <div className="sub-fields">
            <ColorField label={t("text.color")} value={s.shadow.color} onChange={(css, l) => set({ shadow: { ...s.shadow!, color: css } }, l)} />
            <NumberField label={t("text.blur")} value={s.shadow.blur} onChange={(v) => set({ shadow: { ...s.shadow!, blur: v } }, true)} unit="px" step={0.5} min={0} max={200} decimals={0} />
            <NumberField label={t("text.offsetX")} value={s.shadow.x} onChange={(v) => set({ shadow: { ...s.shadow!, x: v } }, true)} unit="px" step={0.5} min={-200} max={200} decimals={0} />
            <NumberField label={t("text.offsetY")} value={s.shadow.y} onChange={(v) => set({ shadow: { ...s.shadow!, y: v } }, true)} unit="px" step={0.5} min={-200} max={200} decimals={0} />
          </div>
        )}

        <Toggle
          label={t("text.background")}
          on={!!s.background}
          onChange={(v) => set({ background: v ? { color: "rgba(0,0,0,0.6)", padding: Math.round(s.size * 0.3), radius: Math.round(s.size * 0.1) } : null })}
        />
        {s.background && (
          <div className="sub-fields">
            <ColorField label={t("text.color")} value={s.background.color} onChange={(css, l) => set({ background: { ...s.background!, color: css } }, l)} />
            <NumberField label={t("text.padding")} value={s.background.padding} onChange={(v) => set({ background: { ...s.background!, padding: v } }, true)} unit="px" step={0.5} min={0} max={500} decimals={0} />
            <NumberField label={t("text.radius")} value={s.background.radius} onChange={(v) => set({ background: { ...s.background!, radius: v } }, true)} unit="px" step={0.5} min={0} max={500} decimals={0} />
          </div>
        )}
        <p className="field-hint">{t("text.opacityHint")}</p>
      </section>

      <section className="inspector-section">
        <h3>{t("text.animation")}</h3>
        {(["animIn", "animOut"] as const).map((key) => (
          <label key={key} className="field inline">
            <span>{t(`text.${key}`)}</span>
            <select value={s[key]} onChange={(e) => set({ [key]: e.target.value as TextAnimation })}>
              {TEXT_ANIMATIONS.map((a) => (
                <option key={a} value={a}>
                  {t(`text.anim.${a}`)}
                </option>
              ))}
            </select>
          </label>
        ))}
        <MotionNote clip={clip} />
        <NumberField label={t("text.animDuration")} value={s.animDuration} onChange={(v) => set({ animDuration: v }, true)} unit="s" step={0.02} min={0.05} max={10} decimals={2} defaultValue={0.5} />
      </section>
      <p className="hint">{t("text.positionHint", { w: W, h: H })}</p>
    </>
  );
}

/** Transition from this clip into the next abutting one on its track. */
export function TransitionSection({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const project = useEditor((s) => s.project);
  const { live } = useClipUpdate(clip.id);
  const edit = useEditor((s) => s.edit);
  const next = nextAbutting(project, clip);
  if (!next) return null;
  const tr = clip.transitionOut;
  const w = tr ? transitionWindow(clip, next, tr) : null;
  const short = tr && w ? handles(project, clip).tail < w.duration / 2 || handles(project, next).head < w.duration / 2 : false;

  return (
    <section className="inspector-section">
      <h3>{t("transition.title")}</h3>
      <label className="field inline">
        <span>{t("transition.type")}</span>
        <select
          value={tr?.kind ?? ""}
          onChange={(e) => {
            const kind = e.target.value as TransitionKind | "";
            // setTransition gives linked audio a matching crossfade.
            edit((d) => setTransition(d, clip.id, kind ? { kind, duration: tr?.duration ?? 1 } : null));
          }}
        >
          <option value="">{t("inspector.none")}</option>
          {TRANSITION_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`transitions.${k}`)}
            </option>
          ))}
        </select>
      </label>
      {tr && (
        <NumberField
          label={t("inspector.motionDuration")}
          value={tr.duration}
          onChange={(v) =>
            live((c, p) => {
              const d = Math.max(1 / p.settings.fps, v);
              if (c.transitionOut) c.transitionOut.duration = d;
              // Keep the linked crossfade in step.
              for (const o of p.clips) if (o.linkId && o.linkId === c.linkId && o.transitionOut) o.transitionOut.duration = d;
            })
          }
          unit="s"
          step={0.02}
          min={0.04}
          max={10}
          decimals={2}
          defaultValue={1}
        />
      )}
      {short && <p className="field-hint warn">{t("transition.noHandles")}</p>}
      {tr && (
        <button className="btn small" onClick={() => edit((d) => setTransition(d, clip.id, null))}>
          {t("transition.remove")}
        </button>
      )}
    </section>
  );
}
