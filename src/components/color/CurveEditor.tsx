import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { bakeCurve, type CurveChannel, type CurvePoint, type Grade } from "edit-shared/model/grade";
import { useEditor } from "../../store/editor";

const SIZE = 200;
const CHANNELS: CurveChannel[] = ["master", "r", "g", "b"];
const STROKE: Record<CurveChannel, string> = { master: "#e8e8ee", r: "#ff5a50", g: "#5ae66e", b: "#5a8cff" };

interface Props {
  curves: Grade["curves"];
  onChange: (channel: CurveChannel, points: CurvePoint[]) => void;
}

/** Curves: click to add a point, drag to shape, double-click a point to remove it. */
export function CurveEditor({ curves, onChange }: Props) {
  const { t } = useTranslation();
  const [channel, setChannel] = useState<CurveChannel>("master");
  const svgRef = useRef<SVGSVGElement>(null);
  const points = curves[channel];
  const st = useEditor.getState;

  const toCurve = (e: { clientX: number; clientY: number }): CurvePoint => {
    const r = svgRef.current!.getBoundingClientRect();
    return [
      Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)),
    ];
  };

  const dragPoint = (index: number, e: React.PointerEvent, pts: CurvePoint[], startGesture = true) => {
    e.stopPropagation();
    e.preventDefault();
    if (startGesture) st().beginGesture();
    const last = pts.length - 1;
    const move = (ev: PointerEvent) => {
      const [x, y] = toCurve(ev);
      const next = pts.map((p) => [...p] as CurvePoint);
      // End points stay at the edges; inner points stay between their neighbours.
      const lo = index === 0 ? 0 : next[index - 1][0] + 0.01;
      const hi = index === last ? 1 : next[index + 1][0] - 0.01;
      next[index] = [index === 0 ? 0 : index === last ? 1 : Math.min(hi, Math.max(lo, x)), y];
      onChange(channel, next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      st().endGesture();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const addPoint = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const [x] = toCurve(e);
    // New points sit on the current curve, then follow the pointer.
    const y = bakeCurve(points)[Math.round(x * 255)];
    const next = [...points, [x, y] as CurvePoint].sort((a, b) => a[0] - b[0]);
    const index = next.findIndex((p) => p[0] === x && p[1] === y);
    // Adding and then dragging the point is one undo step.
    st().beginGesture();
    onChange(channel, next);
    dragPoint(index, e, next, false);
  };

  const removePoint = (index: number) => {
    if (index === 0 || index === points.length - 1) return;
    st().beginGesture();
    onChange(channel, points.filter((_, i) => i !== index));
    st().endGesture();
  };

  const path = (pts: CurvePoint[]) => {
    const baked = bakeCurve(pts, 101);
    return Array.from(baked, (v, i) => `${i ? "L" : "M"}${(i / 100) * SIZE},${(1 - v) * SIZE}`).join("");
  };

  return (
    <div className="curve-editor">
      <div className="curve-tabs">
        {CHANNELS.map((c) => (
          <button key={c} className={`curve-tab ${c} ${channel === c ? "active" : ""}`} onClick={() => setChannel(c)}>
            {t(`color.curve.${c}`)}
          </button>
        ))}
        <button
          className="btn small"
          onClick={() => {
            st().beginGesture();
            onChange(channel, [
              [0, 0],
              [1, 1],
            ]);
            st().endGesture();
          }}
        >
          {t("inspector.reset")}
        </button>
      </div>
      <svg ref={svgRef} className="curve-svg" viewBox={`0 0 ${SIZE} ${SIZE}`} onPointerDown={addPoint}>
        {[0.25, 0.5, 0.75].map((g) => (
          <g key={g} className="curve-grid">
            <line x1={g * SIZE} y1={0} x2={g * SIZE} y2={SIZE} />
            <line x1={0} y1={g * SIZE} x2={SIZE} y2={g * SIZE} />
          </g>
        ))}
        <line className="curve-diagonal" x1={0} y1={SIZE} x2={SIZE} y2={0} />
        {CHANNELS.filter((c) => c !== channel).map((c) => (
          <path key={c} d={path(curves[c])} className="curve-ghost" stroke={STROKE[c]} />
        ))}
        <path d={path(points)} className="curve-line" stroke={STROKE[channel]} />
        {points.map(([x, y], i) => (
          <circle
            key={i}
            className="curve-point"
            cx={x * SIZE}
            cy={(1 - y) * SIZE}
            r={4.5}
            fill={STROKE[channel]}
            onPointerDown={(e) => dragPoint(i, e, points)}
            onDoubleClick={() => removePoint(i)}
          />
        ))}
      </svg>
      <p className="field-hint">{t("color.curveHint")}</p>
    </div>
  );
}
