import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { MediaDetails } from "../components/MediaDetails";
import { Icon } from "edit-shared/Icon";
import { MediaPool } from "../components/MediaPool";
import { fileUrl } from "../lib/backend";
import { cmdAppendToTimeline } from "../lib/commands";
import { formatBytes, formatDuration } from "edit-shared/model/time";
import { useEditor } from "../store/editor";

/** Media page: large pool plus a source preview of the selected file. */
export function MediaPage() {
  const { t } = useTranslation();
  const media = useEditor((s) => s.project.media.find((m) => m.id === s.selectedMediaId));
  const src = media && media.status === "ready" ? fileUrl(media.playbackPath ?? media.path) : undefined;
  const sourcePlayer = useRef<HTMLMediaElement | null>(null);

  return (
    <div className="media-page">
      <MediaPool large />
      <section className="panel source-viewer">
        <div className="panel-head">
          <h2>{t("viewer.source")}</h2>
          {media && <span className="muted small">{media.name}</span>}
        </div>
        <div className="viewer-stage">
          {!media && <p className="hint">{t("media.selectToPreview")}</p>}
          {src && media?.kind === "image" && <img src={src} alt={media.name} />}
          {src && media?.kind === "video" && <video key={src} ref={(el) => void (sourcePlayer.current = el)} src={src} controls />}
          {src && media?.kind === "audio" && (
            <div className="audio-source">
              {media.waveform && <img src={fileUrl(media.waveform)} alt="" />}
              <audio key={src} ref={(el) => void (sourcePlayer.current = el)} src={src} controls />
            </div>
          )}
          {media && !src && <p className="hint">{t(`media.status.${media.status}`)}</p>}
        </div>
        {media && (
          <div className="source-meta">
            <div className="meta-grid">
              <span>{t("inspector.type")}</span>
              <span>{t(`media.kind.${media.kind}`)}</span>
              {media.kind !== "image" && (
                <>
                  <span>{t("inspector.duration")}</span>
                  <span>{formatDuration(media.duration)}</span>
                </>
              )}
              {media.width > 0 && (
                <>
                  <span>{t("inspector.resolution")}</span>
                  <span>
                    {media.width}×{media.height}
                  </span>
                </>
              )}
              {media.videoCodec && (
                <>
                  <span>{t("inspector.videoCodec")}</span>
                  <span>{media.videoCodec}</span>
                </>
              )}
              {media.audioCodec && (
                <>
                  <span>{t("inspector.audioCodec")}</span>
                  <span>{media.audioCodec}</span>
                </>
              )}
              <span>{t("inspector.size")}</span>
              <span>{formatBytes(media.size)}</span>
              <span>{t("inspector.file")}</span>
              <span className="path">{media.path}</span>
            </div>
            <MediaDetails media={media} player={sourcePlayer} />
            <button className="btn primary" disabled={media.status !== "ready"} onClick={() => cmdAppendToTimeline(media.id)}>
              <Icon name="plus" size={14} /> {t("media.appendToTimeline")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
