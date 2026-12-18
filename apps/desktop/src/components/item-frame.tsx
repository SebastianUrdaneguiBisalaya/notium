import { HistoryIcon, PanelRightIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import { Toggle } from "@notium/ui/components/toggle";
import { BacklinksPanel } from "../features/backlinks/components/backlinks-panel";
import { HistorySheet } from "../features/history/components/history-sheet";
import type { DocumentRef } from "../features/tabs/store";
import { useLibraryUi } from "../stores/library-ui";

/** An open note or canvas, with its history and backlinks. */
export function ItemFrame({
  item,
  children,
}: {
  item: DocumentRef;
  children: ReactNode;
}) {
  const t = useTranslation();
  const open = useLibraryUi((state) => state.backlinksOpen);
  const setOpen = useLibraryUi((state) => state.setBacklinksOpen);
  const [history, setHistory] = useState(false);

  return (
    <div className="relative flex min-h-0 flex-1">
      {children}
      {open && <BacklinksPanel {...item} />}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="absolute top-2 right-11"
        aria-label={t("history.title")}
        title={t("history.title")}
        onClick={() => setHistory(true)}
      >
        <HistoryIcon />
      </Button>
      {history && <HistorySheet {...item} onClose={() => setHistory(false)} />}
      <Toggle
        size="sm"
        className="absolute top-2 right-2"
        aria-label={t("backlinks.title")}
        title={t("backlinks.title")}
        pressed={open}
        onPressedChange={setOpen}
      >
        <PanelRightIcon />
      </Toggle>
    </div>
  );
}
