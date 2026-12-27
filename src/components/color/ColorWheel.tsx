import { useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { wheelChroma, type Wheel } from "edit-shared/model/grade";
import { useEditor } from "../../store/editor";
import { NumberField } from "../NumberField";

/** Conic gradient matching wheelChroma, so the puck moves towards the hue under it. */
function hueRing(): string {
  const stops: string[] = [];
  for (let deg = 0; deg <= 360; deg += 15) {
    // CSS conic angles start at 12 o'clock and run clockwise.
    const a = ((90 - deg) * Math.PI) / 180;
    const c = wheelChroma({ x: Math.cos(a), y: Math.sin(a), m: 0 });
    const peak = Math.max(...c.map(Math.abs)) || 1;
    const rgb = c.map((v) => Math.round(255 * Math.min(1, Math.max(0, 0.55 + (0.45 * v) / peak))));
    stops.push(`rgb(${rgb.join(",")}) ${deg}deg`);
  }
  return `conic-gradient(${stops.join(",")})`;
}

interface Props {
  label: string;
  value: Wheel;
  /** Range of the master slider. */
  masterMin: number;
  masterMax: number;
  onChange: (w: Wheel) => void;
}

/** Colour-balance wheel with a draggable puck and a master level. */
export function ColorWheel({ label, value, masterMin, masterMax, onChange }: Props) {
  const { t } = useTranslation();
  const discRef = useRef<HTMLDivElement>(null);
  const ring = useMemo(hueRing, []);
  const st = useEditor.getState;

  const drag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const rect = discRef.current!.getBoundingClientRect();
    const r = rect.width / 2;
    const startX = e.clientX;
    const startY = e.clientY;
    const start = { ...value };
    st().beginGesture();
    const move = (ev: PointerEvent) => {
      // Relative drag (slowed down with Shift) gives fine control, like trackballs.
      const k = (ev.shiftKey ? 0.15 : 1) / r;
      let x = start.x + (ev.clientX - startX) * k;
      let y = start.y - (ev.clientY - startY) * k;
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      onChange({ ...value, m: start.m, x, y });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      st().endGesture();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const reset = () => {
    st().beginGesture();
    onChange({ x: 0, y: 0, m: value.m });
    st().endGesture();
  };

  return (
    <div className="color-wheel">
      <div className="wheel-label">
        <span>{label}</span>
        <button className="icon-btn small" title={t("color.resetWheel")} onClick={reset}>
          ⟲
        </button>
      </div>
      <div className="wheel-disc" ref={discRef} style={{ background: ring }} onPointerDown={drag} onDoubleClick={reset} title={t("color.wheelHint")}>
        <div className="wheel-shade" />
        <div className="wheel-cross" />
        <div className="wheel-puck" style={{ left: `${50 + value.x * 50}%`, top: `${50 - value.y * 50}%` }} />
      </div>
      <NumberField
        label={t("color.master")}
        value={value.m}
        onChange={(m) => onChange({ ...value, m })}
        step={0.002}
        min={masterMin}
        max={masterMax}
        decimals={3}
        defaultValue={0}
      />
    </div>
  );
}
