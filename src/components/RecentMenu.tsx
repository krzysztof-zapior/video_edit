import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { backend } from "../lib/backend";
import { cmdOpenRecent } from "../lib/commands";
import { clearRecent, onRecentChange, recentProjects, removeRecent, type RecentProject } from "../lib/recent";
import { Icon } from "edit-shared/Icon";

const OPEN_EVENT = "videoedit:open-recent";

/** Opens the recent projects menu (Ctrl+Shift+O). */
export function showRecentMenu() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

const folderOf = (path: string) => path.replace(/[\\/][^\\/]*$/, "");
/** File name without the extension: what the user named it when saving. */
const fileTitle = (path: string) => path.replace(/^.*[\\/]/, "").replace(/\.vproj$/i, "");

/** Drop-down next to "Open project" listing recently opened or saved projects. */
export function RecentMenu() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<RecentProject[]>(recentProjects);
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => onRecentChange(() => setList(recentProjects())), []);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);

  useEffect(() => {
    if (!open) return;
    setList(recentProjects());
    // Mark projects whose file is gone (moved, deleted, drive not connected).
    let cancelled = false;
    void Promise.all(recentProjects().map(async (r) => ((await backend.fileExists(r.path).catch(() => false)) ? null : r.path))).then((gone) => {
      if (!cancelled) setMissing(new Set(gone.filter((x): x is string => !!x)));
    });
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      cancelled = true;
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  const when = (at: number) =>
    new Date(at).toLocaleString(i18n.language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="recent" ref={ref}>
      <button className={`icon-btn recent-toggle ${open ? "active" : ""}`} title={`${t("recent.title")} (Ctrl+Shift+O)`} aria-label={t("recent.title")} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden>
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="context-menu recent-menu" role="menu">
          <div className="recent-head">{t("recent.title")}</div>
          {list.length === 0 && <p className="recent-empty">{t("recent.empty")}</p>}
          {list.map((r) => {
            const gone = missing.has(r.path);
            return (
              <div key={r.path} className={`recent-item ${gone ? "gone" : ""}`}>
                <button
                  className="menu-item recent-open"
                  disabled={gone}
                  title={gone ? t("recent.missing") : r.path}
                  onClick={() => {
                    setOpen(false);
                    void cmdOpenRecent(r.path);
                  }}
                >
                  <span className="recent-name">
                    <Icon name="film" size={14} />
                    <span>
                      <b>{fileTitle(r.path)}</b>
                      <small>{gone ? t("recent.missing") : folderOf(r.path)}</small>
                    </span>
                  </span>
                  <span className="recent-when">{when(r.at)}</span>
                </button>
                <button className="icon-btn recent-remove" title={t("recent.remove")} aria-label={t("recent.remove")} onClick={() => removeRecent(r.path)}>
                  <Icon name="close" size={12} />
                </button>
              </div>
            );
          })}
          {list.length > 0 && (
            <>
              <div className="menu-sep" />
              <button className="menu-item" onClick={() => clearRecent()}>
                {t("recent.clear")}
              </button>
            </>
          )}
          <p className="recent-hint">{t("recent.hint")}</p>
        </div>
      )}
    </div>
  );
}
