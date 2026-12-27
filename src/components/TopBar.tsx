import { useTranslation } from "react-i18next";
import { cmdImportMedia, cmdNewProject, cmdOpenProject, cmdSaveProject } from "../lib/commands";
import { useEditor } from "../store/editor";
import { Icon, type IconName } from "edit-shared/Icon";
import { RecentMenu } from "./RecentMenu";

function ToolButton({ icon, title, onClick, disabled }: { icon: IconName; title: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button className="icon-btn" title={title} aria-label={title} onClick={onClick} disabled={disabled}>
      <Icon name={icon} />
    </button>
  );
}

export function TopBar() {
  const { t, i18n } = useTranslation();
  const name = useEditor((s) => s.project.name);
  const dirty = useEditor((s) => s.dirty);
  const lastAutosave = useEditor((s) => s.lastAutosave);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const patchProject = useEditor((s) => s.patchProject);
  const setSettingsOpen = useEditor((s) => s.setSettingsOpen);

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" />
        VideoEdit
      </div>
      <div className="toolbar-group">
        <ToolButton icon="file" title={`${t("menu.new")} (Ctrl+N)`} onClick={cmdNewProject} />
        <ToolButton icon="folder" title={`${t("menu.open")} (Ctrl+O)`} onClick={cmdOpenProject} />
        <RecentMenu />
        <ToolButton icon="save" title={`${t("menu.save")} (Ctrl+S)`} onClick={() => cmdSaveProject()} />
        <ToolButton icon="saveAs" title={`${t("menu.saveAs")} (Ctrl+Shift+S)`} onClick={() => cmdSaveProject(true)} />
        <span className="sep" />
        <ToolButton icon="import" title={`${t("menu.import")} (Ctrl+I)`} onClick={cmdImportMedia} />
        <span className="sep" />
        <ToolButton icon="undo" title={`${t("menu.undo")} (Ctrl+Z)`} onClick={undo} disabled={!canUndo} />
        <ToolButton icon="redo" title={`${t("menu.redo")} (Ctrl+Shift+Z)`} onClick={redo} disabled={!canRedo} />
      </div>
      <div className="project-title">
        <input
          value={name}
          aria-label={t("project.name")}
          spellCheck={false}
          onChange={(e) => patchProject((p) => void (p.name = e.target.value))}
        />
        {dirty && <span className="dirty-dot" title={t("project.unsaved")} />}
        {dirty && lastAutosave && (
          <span className="autosave-note" title={t("project.autosaveHint")}>
            {t("project.autosaved", {
              time: new Date(lastAutosave).toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" }),
            })}
          </span>
        )}
      </div>
      <div className="toolbar-group right">
        <ToolButton icon="help" title={`${t("help.title")} (F1)`} onClick={() => useEditor.getState().setHelp("start")} />
        <ToolButton icon="settings" title={t("menu.settings")} onClick={() => setSettingsOpen(true)} />
      </div>
    </header>
  );
}
