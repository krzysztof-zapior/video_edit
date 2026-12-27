import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LoudnessMeter } from "../components/audio/LoudnessMeter";
import { Mixer } from "../components/audio/Mixer";
import { TrackProcessing } from "../components/audio/TrackProcessing";
import { Icon } from "edit-shared/Icon";
import { Timeline } from "../components/timeline/Timeline";
import { player } from "../engine/player";
import { timecode } from "edit-shared/model/time";
import { useEditor } from "../store/editor";

function MiniTransport() {
  const { t } = useTranslation();
  const playing = useEditor((s) => s.playing);
  const playhead = useEditor((s) => s.playhead);
  const fps = useEditor((s) => s.project.settings.fps);
  return (
    <div className="mini-transport">
      <button className="icon-btn" onClick={() => (player.pause(), useEditor.getState().setPlayhead(0))} title={t("viewer.toStart")}>
        <Icon name="toStart" />
      </button>
      <button className="icon-btn play" onClick={() => player.toggle()} title={t("viewer.playPause")}>
        <Icon name={playing ? "pause" : "play"} size={18} />
      </button>
      <span className="tc current">{timecode(playhead, fps)}</span>
    </div>
  );
}

/** Audio page: timeline on top, mixer and the selected track's EQ/compressor below. */
export function AudioPage() {
  const { t } = useTranslation();
  const allTracks = useEditor((s) => s.project.tracks);
  const tracks = useMemo(() => allTracks.filter((x) => x.kind === "audio"), [allTracks]);
  const [selected, setSelected] = useState<string | null>(null);
  const track = tracks.find((x) => x.id === selected) ?? tracks[0];

  return (
    <div className="audio-page">
      <div className="audio-timeline">
        <MiniTransport />
        <Timeline />
      </div>
      <div className="audio-bottom">
        <section className="panel mixer-panel">
          <div className="panel-head">
            <h2>{t("audio.mixer")}</h2>
            <span className="muted small">{t("audio.mixerHint")}</span>
          </div>
          <Mixer selectedTrack={track?.id ?? null} onSelect={setSelected} />
        </section>
        <section className="panel processing-panel">
          <LoudnessMeter />
          {track && <TrackProcessing track={track} />}
        </section>
      </div>
    </div>
  );
}
