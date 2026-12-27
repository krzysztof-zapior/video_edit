import { shortTime, timecode } from "edit-shared/model/time";
import { rulerScale } from "../../lib/rulerScale";
import { useNoteActions } from "../useNoteActions";
import { useEditor } from "../../store/editor";

interface Props {
  width: number;
  scrollLeft: number;
  viewWidth: number;
  onPointerDown: (e: React.PointerEvent) => void;
}

export function Ruler({ width, scrollLeft, viewWidth, onPointerDown }: Props) {
  const zoom = useEditor((s) => s.zoom);
  const fps = useEditor((s) => s.project.settings.fps);
  const markIn = useEditor((s) => s.project.markIn);
  const markOut = useEditor((s) => s.project.markOut);
  const markers = useEditor((s) => s.project.markers);
  const actions = useNoteActions();
  const edit = (id: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    useEditor.getState().setClipEditor({ clipId: "", noteId: id, x: r.left, y: r.bottom + 6 });
  };
  const { tick: minor, every, frames } = rulerScale(zoom, fps);

  // Only ticks inside the visible window are rendered.
  const from = Math.max(0, Math.floor(scrollLeft / zoom / minor) * minor);
  const to = (scrollLeft + viewWidth + 50) / zoom;
  const ticks: { t: number; major: boolean }[] = [];
  for (let i = Math.round(from / minor); i * minor <= to; i++) ticks.push({ t: i * minor, major: i % every === 0 });
  const label = (t: number) => (frames ? timecode(t, fps) : shortTime(t));

  return (
    <div className="tl-ruler" style={{ width }} onPointerDown={onPointerDown}>
      {ticks.map(({ t, major }) => (
        <div key={t.toFixed(3)} className={`tick ${major ? "major" : ""}`} style={{ left: t * zoom }}>
          {major && <span>{label(t)}</span>}
        </div>
      ))}
      {(markIn !== undefined || markOut !== undefined) && (
        <div
          className="ruler-range"
          style={{ left: (markIn ?? 0) * zoom, width: markOut !== undefined ? (markOut - (markIn ?? 0)) * zoom : undefined, right: markOut === undefined ? 0 : undefined }}
        />
      )}
      {markIn !== undefined && <div className="ruler-mark in" style={{ left: markIn * zoom }} title="In" />}
      {markOut !== undefined && <div className="ruler-mark out" style={{ left: markOut * zoom }} title="Out" />}
      {markers?.map((m) => (
        <button
          key={m.id}
          className={"ruler-marker label-" + m.color}
          style={{ left: m.t * zoom, width: m.duration > 0 ? Math.max(8, m.duration * zoom) : undefined }}
          title={[m.title, m.text].filter(Boolean).join("\n")}
          {...actions.on({ owner: "timeline", ownerId: "", noteId: m.id }, (el) => edit(m.id, el))}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.button === 0) useEditor.getState().setPlayhead(m.t);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            edit(m.id, e.currentTarget);
          }}
        >
          <span>{m.title}</span>
        </button>
      ))}
      <RulerPlayhead zoom={zoom} />
      {actions.menu}
    </div>
  );
}

/** Playhead marker with its time, drawn inside the sticky ruler so it stays visible when scrolling. */
function RulerPlayhead({ zoom }: { zoom: number }) {
  const playhead = useEditor((s) => s.playhead);
  const fps = useEditor((s) => s.project.settings.fps);
  return (
    <>
      <div className="ruler-time" style={{ left: playhead * zoom }}>
        {timecode(playhead, fps)}
      </div>
      <div className="ruler-playhead" style={{ left: playhead * zoom }} />
    </>
  );
}
