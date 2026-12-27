import { memo } from "react";
import { fileUrl } from "../../lib/backend";
import { keyframeTimes } from "edit-shared/model/animation";
import { useEditor } from "../../store/editor";
import type { Clip, MediaItem, TrackKind } from "edit-shared/model/project";
import { isGenerated, sourceSpan } from "edit-shared/model/time";
import { ClipWave } from "./ClipWave";

interface Props {
  clip: Clip;
  media: MediaItem | undefined;
  kind: TrackKind;
  zoom: number;
  selected: boolean;
  onPointerDown: (e: React.PointerEvent, clip: Clip) => void;
  onPointerMove: (e: React.PointerEvent, clip: Clip) => void;
  onContextMenu: (e: React.MouseEvent, clip: Clip) => void;
  onDoubleClick: (clip: Clip) => void;
}

export const ClipView = memo(function ClipView({ clip, media, kind, zoom, selected, onPointerDown, onPointerMove, onContextMenu, onDoubleClick }: Props) {
  const width = Math.max(2, (clip.out - clip.in) * zoom);
  const offline = !isGenerated(clip) && (!media || media.status === "error");
  const thumb = kind === "video" && media?.thumbnail ? `url("${fileUrl(media.thumbnail)}")` : undefined;
  const fadeIn = clip.fadeIn ?? 0;
  const fadeOut = clip.fadeOut ?? 0;
  const keyTimes = keyframeTimes(clip).filter((s) => s >= clip.in - 1e-6 && s <= clip.out + 1e-6);
  const badges: string[] = [];
  if (kind === "video" && clip.transform.scale !== 1) badges.push(`${Math.round(clip.transform.scale * 100)}%`);
  if (clip.ramp) badges.push("∿⏩");
  else if (clip.speed && clip.speed !== 1) badges.push(`${Math.round(clip.speed * 100)}% ⏩`);
  if (clip.hold !== undefined) badges.push("❄");
  if (clip.effects?.length) badges.push("fx");
  if (clip.pitch) badges.push(`♪${clip.pitch > 0 ? "+" : ""}${clip.pitch}`);
  if (clip.kenBurns) badges.push("KB");
  if (clip.intro || clip.outro) badges.push("↔");
  const cls = [
    "clip",
    kind,
    media?.kind === "image" ? "still" : "",
    clip.text ? "title" : "",
    clip.shape ? "shape" : "",
    selected ? "selected" : "",
    offline ? "offline" : "",
    clip.linkId ? "linked" : "",
    clip.disabled ? "disabled" : "",
    clip.color ? "label-clip label-" + clip.color : "",
  ].join(" ");

  return (
    <div
      className={cls}
      style={{ left: clip.start * zoom, width }}
      onPointerDown={(e) => onPointerDown(e, clip)}
      onPointerMove={(e) => onPointerMove(e, clip)}
      onContextMenu={(e) => onContextMenu(e, clip)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick(clip);
      }}
      data-clip-id={clip.id}
      title={media && media.name !== clip.name ? clip.name + "\n" + media.name : clip.name}
    >
      {thumb && <div className="clip-thumbs" style={{ backgroundImage: thumb }} />}
      {kind === "audio" && (
        <ClipWave
          clip={clip}
          path={media && media.status !== "error" ? media.path : ""}
          zoom={zoom}
          fallback={
            media?.waveform ? (
              <div
                className="clip-wave-img"
                style={{
                  backgroundImage: 'url("' + fileUrl(media.waveform) + '")',
                  backgroundSize: sourceSpan(clip, media.duration) * zoom + "px 100%",
                  backgroundPositionX: -clip.in * zoom + "px",
                }}
              />
            ) : (
              <div className="clip-wave" />
            )
          }
        />
      )}
      <div className="clip-label">
        {clip.linkId && <span className="link-mark" />}
        {clip.text && <span className="title-mark">T</span>}
        {clip.shape && <span className="title-mark shape-mark">◇</span>}
        <span>{clip.name}</span>
      </div>
      {badges.length > 0 && <span className="clip-badge">{badges.join(" · ")}</span>}
      {fadeIn > 0 && <div className="fade-ramp in" style={{ width: fadeIn * zoom }} />}
      {fadeOut > 0 && <div className="fade-ramp out" style={{ width: fadeOut * zoom }} />}
      {width > 24 && (
        <>
          <div className="fade-handle in" style={{ left: fadeIn * zoom }} />
          <div className="fade-handle out" style={{ right: fadeOut * zoom }} />
        </>
      )}
      {keyTimes.map((s) => (
        <button
          key={s}
          className="kf-diamond"
          style={{ left: (s - clip.in) * zoom }}
          onPointerDown={(e) => {
            e.stopPropagation();
            useEditor.getState().setPlayhead(clip.start + (s - clip.in));
          }}
          aria-label="Keyframe"
        />
      ))}
      <div className="trim-handle left" />
      <div className="trim-handle right" />
    </div>
  );
});
