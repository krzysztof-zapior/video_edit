import { useTranslation } from "react-i18next";
import type { Clip, ShapeDirection, ShapeStyle, SketchBrush } from "edit-shared/model/project";
import { LINE_ENDS, type LineEnd } from "edit-shared/model/types";
import { lineEnds } from "edit-shared/engine/shapes";
import { sketchLength } from "edit-shared/model/sketch";
import { NumberField } from "./NumberField";
import { ColorField, MotionNote, Toggle } from "./TextInspector";
import { useClipUpdate } from "./useClipUpdate";

/** Settings of a shape clip: look (per kind) and its draw-on / erase animation. */
export function ShapeInspector({ clip }: { clip: Clip }) {
  const { t } = useTranslation();
  const { live, commit } = useClipUpdate(clip.id);
  const s = clip.shape!;
  const set = (patch: Partial<ShapeStyle>, continuous = false) =>
    (continuous ? live : commit)((c) => {
      if (c.shape) Object.assign(c.shape, patch);
    });
  const spot = s.kind === "spotlight";
  const line = s.kind === "line" || s.kind === "arrow";
  const ends = lineEnds(s);
  const sketch = s.kind === "sketch";
  const censor = s.kind === "censor";
  const focus = s.kind === "focus";
  // Drawing on can last the whole clip (spotlights open, censors don't draw).
  const canStretch = s.animIn === "draw" && !spot && !censor;
  const stretched = canStretch && !!s.stretch;
  const flip = (
    <div className="button-row">
      <button className={`btn small ${s.flipX ? "active" : ""}`} onClick={() => set({ flipX: !s.flipX || undefined })} title={t("shapes.flipXHint")}>
        ⇆ {t("shapes.flipX")}
      </button>
      <button className={`btn small ${s.flipY ? "active" : ""}`} onClick={() => set({ flipY: !s.flipY || undefined })} title={t("shapes.flipYHint")}>
        ⇅ {t("shapes.flipY")}
      </button>
    </div>
  );
  const px = (label: string, key: "width" | "height" | "stroke" | "radius" | "head" | "feather", min: number, max: number) => (
    <NumberField label={label} value={s[key] ?? 0} onChange={(v) => set({ [key]: v }, true)} unit="px" step={0.5} min={min} max={max} decimals={0} />
  );

  const capFields = (
    <>
                {(["startCap", "endCap"] as const).map((which) => (
                  <label className="field inline" key={which}>
                    <span>{t(`shapes.${which}`)}</span>
                    <select value={which === "startCap" ? ends.start : ends.end} onChange={(e) => set({ [which]: e.target.value as LineEnd, head: s.head ?? Math.round(s.stroke * 4) })}>
                      {LINE_ENDS.map((v) => (
                        <option key={v} value={v}>
                          {t(`shapes.end.${v}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                {(ends.start !== "none" || ends.end !== "none") && px(t("shapes.head"), "head", 0, 1000)}
    </>
  );
  return (
    <>
      <section className="inspector-section">
        <h3>{t(`shapes.kind.${s.kind}`)}</h3>
        {px(t(line ? "shapes.length" : "shapes.width"), "width", 8, 8000)}
        {!line && px(t("shapes.height"), "height", 8, 8000)}
        {censor ? (
          <>
            <label className="field inline">
              <span>{t("censor.mode")}</span>
              <select value={s.censor ?? "blur"} onChange={(e) => set({ censor: e.target.value as "blur" | "pixelate" })}>
                <option value="blur">{t("censor.blur")}</option>
                <option value="pixelate">{t("censor.pixelate")}</option>
              </select>
            </label>
            <NumberField label={t(s.censor === "pixelate" ? "censor.block" : "censor.strength")} value={s.amount ?? 30} onChange={(v) => set({ amount: v }, true)} unit="px" step={0.5} min={2} max={400} decimals={0} />
            <label className="field inline">
              <span>{t("shapes.window")}</span>
              <select value={s.window ?? "rect"} onChange={(e) => set({ window: e.target.value as "rect" | "ellipse" })}>
                <option value="rect">{t("shapes.windowRect")}</option>
                <option value="ellipse">{t("shapes.windowEllipse")}</option>
              </select>
            </label>
            {px(t("shapes.feather"), "feather", 0, 400)}
            <p className="field-hint">{t("censor.hint")}</p>
          </>
        ) : focus ? (
          <>
            {px(t("focus.width"), "stroke", 4, 1000)}
            <NumberField label={t("censor.strength")} value={s.amount ?? 15} onChange={(v) => set({ amount: v }, true)} unit="px" step={0.5} min={1} max={400} decimals={0} />
            {px(t("shapes.feather"), "feather", 0, 400)}
            <ColorField label={t("shapes.dim")} value={s.dim ?? "rgba(0, 0, 0, 0)"} onChange={(css, l) => set({ dim: css }, l)} />
            <NumberField label={t("sketch.smoothing")} value={s.smoothing ?? 0.5} onChange={(v) => set({ smoothing: v }, true)} factor={100} unit="%" step={1} min={0} max={100} decimals={0} defaultValue={0.5} />
            {flip}
            <p className="field-hint">{t("focus.hint")}</p>
          </>
        ) : sketch ? (
          <>
            <label className="field inline">
              <span>{t("sketch.brush")}</span>
              <select value={s.brush ?? "pen"} onChange={(e) => set({ brush: e.target.value as SketchBrush })}>
                {(["pen", "pencil", "marker"] as const).map((b) => (
                  <option key={b} value={b}>
                    {t(`sketch.brushes.${b}`)}
                  </option>
                ))}
              </select>
            </label>
            <ColorField label={t("shapes.color")} value={s.color} onChange={(css, l) => set({ color: css }, l)} />
            {px(t("shapes.stroke"), "stroke", 1, 400)}
            <NumberField label={t("sketch.smoothing")} value={s.smoothing ?? 0.5} onChange={(v) => set({ smoothing: v }, true)} factor={100} unit="%" step={1} min={0} max={100} decimals={0} defaultValue={0.5} />
            {px(t("sketch.head"), "head", 0, 1000)}
            {flip}
          </>
        ) : spot ? (
          <>
            <label className="field inline">
              <span>{t("shapes.window")}</span>
              <select value={s.window ?? "rect"} onChange={(e) => set({ window: e.target.value as "rect" | "ellipse" })}>
                <option value="rect">{t("shapes.windowRect")}</option>
                <option value="ellipse">{t("shapes.windowEllipse")}</option>
              </select>
            </label>
            <ColorField label={t("shapes.dim")} value={s.dim ?? "rgba(0,0,0,0.6)"} onChange={(css, l) => set({ dim: css }, l)} />
            {px(t("shapes.feather"), "feather", 0, 400)}
            {s.window !== "ellipse" && px(t("shapes.radius"), "radius", 0, 2000)}
            {px(t("shapes.outline"), "stroke", 0, 200)}
            {s.stroke > 0 && <ColorField label={t("shapes.color")} value={s.color} onChange={(css, l) => set({ color: css }, l)} />}
          </>
        ) : (
          <>
            <ColorField label={t("shapes.color")} value={s.color} onChange={(css, l) => set({ color: css }, l)} />
            {px(t("shapes.stroke"), "stroke", 0, 400)}
            {s.kind === "rect" && px(t("shapes.radius"), "radius", 0, 2000)}
            {(s.kind === "rect" || s.kind === "ellipse" || (s.kind === "area" && !s.open)) && (
              <>
                <Toggle label={t("shapes.fill")} on={!!s.fill} onChange={(v) => set({ fill: v ? "rgba(255, 212, 0, 0.25)" : null })} />
                {s.fill && <ColorField label={t("shapes.fillColor")} value={s.fill} onChange={(css, l) => set({ fill: css }, l)} />}
              </>
            )}
            {s.kind === "area" && (
              <>
                <Toggle label={t("area.smooth")} on={!!s.smooth} onChange={(v) => set({ smooth: v || undefined })} />
                {s.open && capFields}
                {flip}
              </>
            )}
            {line && (
              <>
                {capFields}
                {flip}
                <NumberField label={t("shapes.curve")} value={s.curve ?? 0} onChange={(v) => set({ curve: v || undefined }, true)} factor={100} unit="%" step={1} min={-100} max={100} decimals={0} defaultValue={0} />
                <label className="field inline">
                  <span>{t("shapes.cap")}</span>
                  <select value={s.cap ?? "round"} onChange={(e) => set({ cap: e.target.value as "round" | "butt" })}>
                    <option value="round">{t("shapes.capRound")}</option>
                    <option value="butt">{t("shapes.capButt")}</option>
                  </select>
                </label>
              </>
            )}
          </>
        )}
        <p className="field-hint">{t("shapes.boxHint")}</p>
      </section>

      <section className="inspector-section">
        <h3>{t("shapes.animation")}</h3>
        <label className="field inline">
          <span>{t("shapes.in")}</span>
          <select value={s.animIn} onChange={(e) => {
              const animIn = e.target.value as ShapeStyle["animIn"];
              // A focus window fades in quickly but draws at the pace of the hand.
              const time = focus ? { animDuration: animIn === "draw" ? Math.min(20, Math.max(0.2, sketchLength(s.strokes ?? []))) : 0.4 } : {};
              set({ animIn, ...time });
            }}>
            {!censor && <option value="draw">{t(spot ? "shapes.inIris" : "shapes.inDraw")}</option>}
            <option value="fade">{t("shapes.fade")}</option>
            <option value="none">{t("shapes.none")}</option>
          </select>
        </label>
        <label className="field inline">
          <span>{t("shapes.out")}</span>
          <select value={s.animOut} onChange={(e) => set({ animOut: e.target.value as ShapeStyle["animOut"] })}>
            {!spot && !censor && !focus && <option value="erase">{t("shapes.outErase")}</option>}
            <option value="fade">{t("shapes.fade")}</option>
            <option value="none">{t("shapes.none")}</option>
          </select>
        </label>
        {(sketch || (focus && s.animIn === "draw")) && (
          <label className="field inline">
            <span>{t("sketch.timing")}</span>
            <select value={s.timing ?? "drawn"} onChange={(e) => set({ timing: e.target.value as "drawn" | "even" })} title={t("sketch.timingHint")}>
              <option value="drawn">{t("sketch.timingDrawn")}</option>
              <option value="even">{t("sketch.timingEven")}</option>
            </select>
          </label>
        )}
        {!spot && !sketch && !censor && !focus && (
          <label className="field inline">
            <span>{t("shapes.direction")}</span>
            <select value={s.direction} onChange={(e) => set({ direction: e.target.value as ShapeDirection })}>
              {(["forward", "reverse", "center"] as const).map((d) => (
                <option key={d} value={d}>
                  {t(`shapes.dir.${line ? "line" : "closed"}.${d}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        <MotionNote clip={clip} />
        {canStretch && (
          <Toggle label={t("shapes.stretch")} on={!!s.stretch} onChange={(on) => set({ stretch: on || undefined })} />
        )}
        {canStretch && <p className="field-hint">{t(s.stretch ? "shapes.stretchOn" : "shapes.stretchOff")}</p>}
        {sketch || focus ? (
          <>
            {!stretched && <NumberField label={t(focus && s.animIn !== "draw" ? "focus.inTime" : "sketch.drawTime")} value={s.animDuration} onChange={(v) => set({ animDuration: v }, true)} unit="s" step={0.01} min={0.05} max={60} decimals={2} />}
            <NumberField label={t("sketch.outTime")} value={s.outDuration ?? 0.4} onChange={(v) => set({ outDuration: v }, true)} unit="s" step={0.01} min={0.05} max={10} decimals={2} defaultValue={0.4} />
            {!focus && <p className="field-hint">{t("sketch.timeHint")}</p>}
          </>
        ) : (
          (!stretched || s.animOut !== "none") && (
            <NumberField label={t(stretched ? "shapes.outDuration" : "shapes.duration")} value={s.animDuration} onChange={(v) => set({ animDuration: v }, true)} unit="s" step={0.01} min={0.05} max={10} decimals={2} defaultValue={0.6} />
          )
        )}
      </section>
    </>
  );
}
