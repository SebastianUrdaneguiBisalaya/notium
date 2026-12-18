import { HistoryIcon, PanelRightIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import { Toggle } from "@notium/ui/components/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@notium/ui/components/tooltip";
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
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute top-2 right-11"
              aria-label={t("history.title")}
              onClick={() => setHistory(true)}
            />
          }
        >
          <HistoryIcon />
        </TooltipTrigger>
        <TooltipContent side="bottom">{t("history.title")}</TooltipContent>
      </Tooltip>
      {history && <HistorySheet {...item} onClose={() => setHistory(false)} />}
      <Tooltip>
        <TooltipTrigger
          render={
            <Toggle
              size="sm"
              className="absolute top-2 right-2"
              aria-label={t("backlinks.title")}
              pressed={open}
              onPressedChange={setOpen}
            />
          }
        >
          <PanelRightIcon />
        </TooltipTrigger>
        <TooltipContent side="bottom">{t("backlinks.title")}</TooltipContent>
      </Tooltip>
    </div>
  );
}
