import { useTranslation } from "react-i18next";
import { useEditor, type Page } from "../store/editor";
import { Icon, type IconName } from "edit-shared/Icon";

const TABS: { id: Page | "color" | "audio"; icon: IconName; ready: boolean }[] = [
  { id: "media", icon: "media", ready: true },
  { id: "edit", icon: "edit", ready: true },
  { id: "color", icon: "color", ready: true },
  { id: "audio", icon: "audio", ready: true },
  { id: "deliver", icon: "deliver", ready: true },
];

export function PageTabs() {
  const { t } = useTranslation();
  const page = useEditor((s) => s.page);
  const setPage = useEditor((s) => s.setPage);
  return (
    <nav className="page-tabs">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          className={`page-tab ${page === tab.id ? "active" : ""}`}
          disabled={!tab.ready}
          title={tab.ready ? undefined : t("page.comingSoon")}
          onClick={() => tab.ready && setPage(tab.id as Page)}
        >
          <Icon name={tab.icon} size={18} />
          <span>{t(`page.${tab.id}`)}</span>
        </button>
      ))}
    </nav>
  );
}
