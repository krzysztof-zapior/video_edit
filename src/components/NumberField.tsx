import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useEditor } from "../store/editor";

interface Props {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  /** Shown value = stored value × factor (e.g. 100 for percentages). */
  factor?: number;
  unit?: string;
  decimals?: number;
  defaultValue?: number;
  /** Extra controls after the input (e.g. keyframe buttons). */
  extra?: React.ReactNode;
  disabled?: boolean;
}

/** Numeric field whose label can be dragged horizontally to scrub the value. */
export function NumberField({ label, value, onChange, step = 1, min = -Infinity, max = Infinity, factor = 1, unit, decimals = 1, defaultValue, extra, disabled }: Props) {
  const { t } = useTranslation();
  const shown = value * factor;
  const [text, setText] = useState(shown.toFixed(decimals));
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) setText(shown.toFixed(decimals));
  }, [shown, decimals]);

  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const commitText = () => {
    editing.current = false;
    const v = Number(text.replace(",", "."));
    if (Number.isFinite(v)) {
      useEditor.getState().beginGesture();
      onChange(clamp(v) / factor);
      useEditor.getState().endGesture();
    } else {
      setText(shown.toFixed(decimals));
    }
  };

  const onScrubStart = (e: React.PointerEvent) => {
    if (e.button !== 0 || disabled) return;
    e.preventDefault();
    const startX = e.clientX;
    const startValue = shown;
    useEditor.getState().beginGesture();
    const move = (ev: PointerEvent) => {
      const fine = ev.shiftKey ? 0.1 : ev.ctrlKey ? 10 : 1;
      onChange(clamp(startValue + (ev.clientX - startX) * step * fine) / factor);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      useEditor.getState().endGesture();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div className={`number-field ${extra ? "with-extra" : ""} ${disabled ? "disabled" : ""}`}>
      <span
        className="scrub-label"
        onPointerDown={onScrubStart}
        onDoubleClick={() => {
          if (defaultValue === undefined) return;
          useEditor.getState().beginGesture();
          onChange(defaultValue);
          useEditor.getState().endGesture();
        }}
        title={t(defaultValue !== undefined ? "inspector.scrubResetHint" : "inspector.scrubHint")}
      >
        {label}
      </span>
      <div className="number-input">
        <input
          value={text}
          disabled={disabled}
          onFocus={() => (editing.current = true)}
          onChange={(e) => setText(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              editing.current = false;
              setText(shown.toFixed(decimals));
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        {unit && <span className="unit">{unit}</span>}
      </div>
      {extra}
    </div>
  );
}
