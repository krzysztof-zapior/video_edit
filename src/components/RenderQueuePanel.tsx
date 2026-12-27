import { useTranslation } from "react-i18next";
import { runQueue, stopQueue, useRenderQueue } from "../engine/renderQueue";
import { backend, basename } from "../lib/backend";
import { formatDuration } from "edit-shared/model/time";
import { Icon } from "edit-shared/Icon";

/** Jobs waiting, rendering and finished, with start/stop controls. */
export function RenderQueuePanel() {
  const { t } = useTranslation();
  const jobs = useRenderQueue((q) => q.jobs);
  const running = useRenderQueue((q) => q.running);
  const { remove, clearFinished } = useRenderQueue.getState();
  const queued = jobs.filter((j) => j.status === "queued").length;

  return (
    <section className="panel render-queue">
      <div className="panel-head">
        <h2>
          {t("queue.title")} {jobs.length > 0 && <span className="muted small">({jobs.length})</span>}
        </h2>
        <div className="panel-actions">
          {running ? (
            <button className="btn small danger" onClick={stopQueue}>
              {t("queue.stop")}
            </button>
          ) : (
            <button className="btn small primary" disabled={!queued} onClick={() => void runQueue()}>
              <Icon name="play" size={10} /> {t("queue.start", { n: queued })}
            </button>
          )}
          <button className="btn small" disabled={!jobs.some((j) => j.status !== "queued" && j.status !== "rendering")} onClick={clearFinished}>
            {t("queue.clear")}
          </button>
        </div>
      </div>
      <div className="queue-list">
        {jobs.length === 0 && <p className="hint">{t("queue.empty")}</p>}
        {jobs.map((j) => {
          const pct = j.progress ? (j.progress.frame / j.progress.total) * 100 : 0;
          const f = j.settings.format;
          return (
            <div key={j.id} className={`queue-job ${j.status}`}>
              <div className="queue-job-head">
                <span className={`queue-status ${j.status}`}>{t(`queue.status.${j.status}`)}</span>
                <strong>{j.label}</strong>
                <span className="muted small">{f ? `${f.width}×${f.height}` : ""}</span>
                <span className="queue-file" title={j.settings.output}>
                  {basename(j.settings.output)}
                </span>
                {j.status === "done" && (
                  <button className="icon-btn small" title={t("deliver.showInFolder")} onClick={() => backend.reveal(j.settings.output)}>
                    <Icon name="reveal" size={12} />
                  </button>
                )}
                {j.status !== "rendering" && (
                  <button className="icon-btn small" title={t("queue.remove")} onClick={() => remove(j.id)}>
                    <Icon name="close" size={12} />
                  </button>
                )}
              </div>
              {j.status === "rendering" && (
                <div className="render-progress">
                  <div className="progress-bar">
                    <div style={{ width: `${pct}%` }} />
                  </div>
                  <div className="progress-meta">
                    <span>{j.progress ? `${j.progress.frame} / ${j.progress.total}` : t("deliver.starting")}</span>
                    {j.progress && (
                      <span>
                        {j.progress.speed.toFixed(1)} fps · {t("deliver.eta")} {formatDuration(j.progress.eta)}
                      </span>
                    )}
                  </div>
                </div>
              )}
              {j.status === "done" && j.seconds !== undefined && <div className="muted small">{t("deliver.done", { seconds: j.seconds.toFixed(1) })}</div>}
              {j.status === "error" && <pre className="queue-error">{j.error}</pre>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
