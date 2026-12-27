import { useTranslation } from "react-i18next";
import type { Track } from "edit-shared/model/project";
import { useEditor } from "../../store/editor";
import { Icon } from "edit-shared/Icon";

interface Props {
  track: Track;
  row: number;
  /** Target of Ctrl+V for pasted images and text. */
  active: boolean;
  divider: boolean;
  onToggle: (key: "muted" | "locked" | "hidden" | "solo" | "sync") => void;
  onResizeStart: (e: React.PointerEvent) => void;
  onRemove: () => void;
  canRemove: boolean;
}

export function TrackHeader({ track, row, active, divider, onToggle, onResizeStart, onRemove, canRemove }: Props) {
  const { t } = useTranslation();
  const visibilityKey = track.kind === "video" ? "hidden" : "muted";
  const off = track[visibilityKey];
  return (
    <div className={`tl-head ${track.kind} ${divider ? "divider" : ""} ${active ? "active" : ""}`} style={{ gridRow: row }} onPointerDown={() => useEditor.getState().setActiveTrack(track.id)}>
      <span className="track-name">{track.name}</span>
      <div className="track-buttons">
        <button
          className={`icon-btn small ${off ? "warn" : ""}`}
          title={t(track.kind === "video" ? (off ? "timeline.showTrack" : "timeline.hideTrack") : off ? "timeline.unmute" : "timeline.mute")}
          onClick={() => onToggle(visibilityKey)}
        >
          <Icon name={track.kind === "video" ? (off ? "eyeOff" : "eye") : off ? "mute" : "volume"} size={14} />
        </button>
        {track.kind === "audio" && (
          <button className={`icon-btn small solo-btn ${track.solo ? "solo-on" : ""}`} title={t("audio.solo")} onClick={() => onToggle("solo")}>
            S
          </button>
        )}
        <button
          className={`icon-btn small sync-btn ${track.sync ? "sync-on" : ""}`}
          title={t(track.sync ? "timeline.syncOn" : "timeline.syncOff")}
          onClick={() => onToggle("sync")}
        >
          <Icon name="sync" size={13} />
        </button>
        <button
          className={`icon-btn small ${track.locked ? "warn" : ""}`}
          title={t(track.locked ? "timeline.unlock" : "timeline.lock")}
          onClick={() => onToggle("locked")}
        >
          <Icon name={track.locked ? "lock" : "unlock"} size={14} />
        </button>
        {canRemove && (
          <button className="icon-btn small hover-only" title={t("timeline.removeTrack")} onClick={onRemove}>
            <Icon name="close" size={12} />
          </button>
        )}
      </div>
      <div className="track-resize" onPointerDown={onResizeStart} title={t("timeline.resizeTrack")} />
    </div>
  );
}
