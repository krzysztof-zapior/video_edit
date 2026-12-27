import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { HelpDialog as SharedHelp } from "edit-shared/HelpDialog";
import { helpTopics } from "../help/content";
import { useEditor } from "../store/editor";

/** Tutorials, how-tos and the keyboard reference (F1). */
export function HelpDialog() {
  const { t, i18n } = useTranslation();
  const help = useEditor((s) => s.help);
  const setHelp = useEditor((s) => s.setHelp);
  const topics = useMemo(() => helpTopics(i18n.language), [i18n.language]);
  if (!help) return null;
  return <SharedHelp topics={topics} current={help} onSelect={setHelp} onClose={() => setHelp(null)} labels={{ title: t("help.title"), search: t("help.search"), noMatches: t("notes.noMatches"), close: t("common.close") }} />;
}
