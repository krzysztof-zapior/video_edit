import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { nextEditPoint, player } from "../engine/player";
import { cmdMarkIn, cmdMarkOut, cmdSaveStill, cmdStartSketch, cmdToggleCinema } from "../lib/commands";
import { dockViewer, popoutRoot, undockViewer } from "../lib/popout";
import { markedRange, projectDuration } from "edit-shared/model/ops";
import { timecode } from "edit-shared/model/time";
import { useEditor } from "../store/editor";
import { Icon } from "edit-shared/Icon";
import { FormatSelect } from "./FormatSelect";
import { SafeZones } from "./SafeZones";
import { SketchOverlay } from "./SketchOverlay";
import { AreaOverlay } from "./AreaOverlay";
import { LineOverlay } from "./LineOverlay";
import { TransformOverlay } from "./TransformOverlay";
import type { OutputFormat } from "edit-shared/engine/compositor";

function Timecode() {
  const playhead = useEditor((s) => s.playhead);
  const fps = useEditor((s) => s.project.settings.fps);
  const rate = useEditor((s) => (s.playing ? s.playRate : 1));
  return (
    <span className="tc current">
      {timecode(playhead, fps)}
      {rate !== 1 && <span className="rate-badge">{rate < 0 ? "◀ " : ""}{Math.abs(rate)}×</span>}
    </span>
  );
}

function MarksInfo() {
  const { t } = useTranslation();
  const fps = useEditor((s) => s.project.settings.fps);
  const markIn = useEditor((s) => s.project.markIn);
  const markOut = useEditor((s) => s.project.markOut);
  const project = useEditor((s) => s.project);
  if (markIn === undefined && markOut === undefined) return null;
  const range = markedRange(project);
  return (
    <div className="marks-info">
      <span>{t("viewer.in")} {markIn !== undefined ? timecode(markIn, fps) : "—"}</span>
      <span>{t("viewer.out")} {markOut !== undefined ? timecode(markOut, fps) : "—"}</span>
      {range && <span>Δ {timecode(range.to - range.from, fps)}</span>}
    </div>
  );
}

/**
 * The viewer where it currently lives: in the page, or in its own window when
 * undocked (the page then shows a placeholder with a button to bring it back).
 */
export function ViewerSlot({ output }: { output?: OutputFormat }) {
  const { t } = useTranslation();
  const popout = useEditor((s) => s.viewerPopout);
  const root = popout ? popoutRoot() : null;
  if (!root) return <Viewer output={output} />;
  return (
    <>
      <section className="panel viewer viewer-away">
        <p>{t("viewer.undockedHere")}</p>
        <button className="btn" onClick={dockViewer}>
          {t("viewer.dock")}
        </button>
      </section>
      {createPortal(<Viewer output={output} undocked />, root)}
    </>
  );
}

/** With `output`, the viewer previews that output frame (Deliver page) instead of the timeline's. */
export function Viewer({ output, undocked = false }: { output?: OutputFormat; undocked?: boolean }) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playing = useEditor((s) => s.playing);
  const fps = useEditor((s) => s.project.settings.fps);
  const settings = useEditor((s) => s.project.settings);
  const duration = useEditor((s) => projectDuration(s.project));
  const setPlayhead = useEditor((s) => s.setPlayhead);
  const sketching = useEditor((s) => s.sketching);
  const cinema = useEditor((s) => s.cinema);
  const drawingArea = useEditor((s) => s.drawingArea);
  const drawingLine = useEditor((s) => s.drawingLine);

  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current!;
    player.attach(canvas);
    setCanvasEl(canvas);
    return () => player.detach(canvas);
  }, []);

  const outputFormat = useEditor((s) => s.outputFormat);
  const viewOutput = useEditor((s) => s.viewOutput);
  const setViewOutput = useEditor((s) => s.setViewOutput);
  // The switch is offered only when the output's shape differs from the timeline's.
  const reframed =
    !!outputFormat && Math.abs(outputFormat.width / outputFormat.height - settings.width / settings.height) > 1e-3;
  const shown = output ?? (reframed && viewOutput ? outputFormat : undefined) ?? undefined;

  useEffect(() => {
    player.setOutput(shown ?? null);
    return () => player.setOutput(null);
  }, [shown]);
  const frameW = shown?.width ?? settings.width;
  const frameH = shown?.height ?? settings.height;

  const [safe, setSafe] = useState(() => {
    try {
      return localStorage.getItem("videoedit.safeZones") === "1";
    } catch {
      return false;
    }
  });
  const toggleSafe = () => {
    setSafe(!safe);
    try {
      localStorage.setItem("videoedit.safeZones", safe ? "0" : "1");
    } catch {
      // Remembering is a convenience only.
    }
  };

  const jumpEdit = (dir: 1 | -1) => {
    const st = useEditor.getState();
    const target = nextEditPoint(st.project, st.playhead, dir);
    if (target !== null) {
      player.pause();
      setPlayhead(target);
    }
  };

  return (
    <section className={`panel viewer ${cinema ? "cinema" : ""}`}>
      <div className="panel-head">
        <h2>{t(shown ? "viewer.output" : "viewer.timeline")}</h2>
        {!output && <FormatSelect />}
        {!output && reframed && (
          <div className="view-switch" role="group" aria-label={t("viewer.frameView")}>
            <button className={!viewOutput ? "active" : ""} onClick={() => setViewOutput(false)} title={t("viewer.showTimelineHint")}>
              {t("viewer.timelineShort")}
            </button>
            <button className={viewOutput ? "active" : ""} onClick={() => setViewOutput(true)} title={t("viewer.showOutputHint")}>
              {t("viewer.outputShort")} {outputFormat!.width}×{outputFormat!.height}
            </button>
          </div>
        )}
        <button
          className="btn small"
          onClick={() => (undocked ? dockViewer() : undockViewer(t("viewer.windowTitle")))}
          title={t(undocked ? "viewer.dockHint" : "viewer.undockHint")}
        >
          {undocked ? t("viewer.dock") : "⧉ " + t("viewer.undock")}
        </button>
        {!shown && (
          <button
            className={`btn small ${sketching ? "active" : ""}`}
            onClick={() => (sketching ? useEditor.getState().setSketching(false) : cmdStartSketch())}
            title={t("sketch.startHint")}
          >
            ✎ {t("sketch.start")}
          </button>
        )}
        <button className="btn small" onClick={() => void cmdToggleCinema()} title={t("viewer.cinemaButtonHint")}>
          ⛶ {t("viewer.cinema")}
        </button>
        <button className={`btn small safe-toggle ${safe ? "active" : ""}`} onClick={toggleSafe} title={t("viewer.safe.hint")}>
          {t("viewer.safe.label")}
        </button>
        <span className="muted small">
          {frameW}×{frameH} · {settings.fps} fps
        </span>
      </div>
      {!shown && sketching && <SketchOverlay canvas={canvasEl} stage={stageEl} />}
      {!shown && drawingArea && !sketching && <AreaOverlay canvas={canvasEl} stage={stageEl} />}
      {!shown && drawingLine && !sketching && <LineOverlay kind={drawingLine} canvas={canvasEl} stage={stageEl} />}
      <div className="viewer-stage" ref={setStageEl} onDoubleClick={cinema ? () => void cmdToggleCinema(false) : undefined}>
        <canvas ref={canvasRef} style={{ aspectRatio: `${frameW} / ${frameH}` }} />
        <MarksInfo />
        {safe && !cinema && <SafeZones canvas={canvasEl} frameW={frameW} frameH={frameH} />}
        {!shown && !sketching && !drawingArea && !drawingLine && !cinema && <TransformOverlay canvas={canvasEl} />}
      </div>
      <div className="transport">
        <Timecode />
        <div className="transport-buttons">
          <button className="icon-btn" title={`${t("viewer.markIn")} (I)`} onClick={cmdMarkIn}>
            <Icon name="markIn" />
          </button>
          <span className="sep" />
          <button className="icon-btn" title={`${t("viewer.toStart")} (Home)`} onClick={() => (player.pause(), setPlayhead(0))}>
            <Icon name="toStart" />
          </button>
          <button className="icon-btn" title={`${t("viewer.prevEdit")} (↑)`} onClick={() => jumpEdit(-1)}>
            <Icon name="stepBack" />
          </button>
          <button className="icon-btn" title={`${t("viewer.prevFrame")} (←)`} onClick={() => player.step(-1)}>
            <Icon name="stepBack" size={13} />
          </button>
          <button className="icon-btn play" title={`${t("viewer.playPause")} (Space · J/K/L)`} onClick={() => player.toggle()}>
            <Icon name={playing ? "pause" : "play"} size={20} />
          </button>
          <button className="icon-btn" title={`${t("viewer.nextFrame")} (→)`} onClick={() => player.step(1)}>
            <Icon name="stepFwd" size={13} />
          </button>
          <button className="icon-btn" title={`${t("viewer.nextEdit")} (↓)`} onClick={() => jumpEdit(1)}>
            <Icon name="stepFwd" />
          </button>
          <button className="icon-btn" title={`${t("viewer.toEnd")} (End)`} onClick={() => (player.pause(), setPlayhead(duration))}>
            <Icon name="toEnd" />
          </button>
          <span className="sep" />
          <button className="icon-btn" title={`${t("viewer.markOut")} (O)`} onClick={cmdMarkOut}>
            <Icon name="markOut" />
          </button>
          {!output && (
            <>
              <span className="sep" />
              <button className="icon-btn still-btn" title={`${t("still.button")} (Ctrl+Alt+G)`} onClick={() => void cmdSaveStill()}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                  <path d="M2 5h2.5l1.2-1.8h4.6L11.5 5H14v8H2z" strokeLinejoin="round" />
                  <circle cx="8" cy="9" r="2.4" />
                </svg>
              </button>
            </>
          )}
        </div>
        <span className="tc total">{timecode(duration, fps)}</span>
      </div>
    </section>
  );
}
