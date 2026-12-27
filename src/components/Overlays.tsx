// Floating UI: toasts and the media drag ghost.
import { useTranslation } from "react-i18next";
import { EFFECT_PREFIX, SHAPE_PREFIX, TITLE_PREFIX, TRANSITION_PREFIX } from "../lib/commands";
import { FOLDER_PREFIX, folderAt } from "../lib/mediaDrag";
import { useEditor } from "../store/editor";
import { Icon } from "edit-shared/Icon";

export function Toasts() {
  const toasts = useEditor((s) => s.toasts);
  const dismiss = useEditor((s) => s.dismissToast);
  return (
    <div className="toasts" role="status">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <Icon name={t.kind === "error" ? "alert" : "check"} />
          <span>{t.text}</span>
          <button className="icon-btn small" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <Icon name="close" size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function DragGhost() {
  const { t } = useTranslation();
  const drag = useEditor((s) => s.mediaDrag);
  const folders = useEditor((s) => s.project.folders);
  const selected = useEditor((s) => s.mediaSelection);
  const media = useEditor((s) => s.project.media.find((m) => m.id === s.mediaDrag?.mediaId));
  if (!drag) return null;
  const label = drag.mediaId.startsWith(TITLE_PREFIX)
    ? t(`titles.${drag.mediaId.slice(TITLE_PREFIX.length)}`)
    : drag.mediaId.startsWith(SHAPE_PREFIX)
      ? t(`shapes.preset.${drag.mediaId.slice(SHAPE_PREFIX.length)}`)
      : drag.mediaId.startsWith(TRANSITION_PREFIX)
      ? t(`transitions.${drag.mediaId.slice(TRANSITION_PREFIX.length)}`)
      : drag.mediaId.startsWith(EFFECT_PREFIX)
      ? t(`effects.kind.${drag.mediaId.slice(EFFECT_PREFIX.length)}`)
      : drag.mediaId.startsWith(FOLDER_PREFIX)
      ? folders?.find((f) => f.id === drag.mediaId.slice(FOLDER_PREFIX.length))?.name
      : media && selected.length > 1 && selected.includes(media.id) && folderAt(drag.x, drag.y) !== null
      ? t("media.files", { n: selected.length })
      : media?.name;
  if (!label) return null;
  return (
    <div className="drag-ghost" style={{ left: drag.x + 12, top: drag.y + 12 }}>
      {label}
    </div>
  );
}
