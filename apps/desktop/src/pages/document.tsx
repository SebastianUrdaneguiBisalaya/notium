import { Navigate, useParams } from "@tanstack/react-router";
import { HistoryIcon, PanelRightIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import { documentQueryOptions, useQuery } from "@notium/query";
import { Button } from "@notium/ui/components/button";
import { Toggle } from "@notium/ui/components/toggle";
import { BacklinksPanel } from "../features/backlinks/components/backlinks-panel";
import { NoteEditor } from "../features/editor/components/note-editor";
import { HistorySheet } from "../features/history/components/history-sheet";
import { useTabs } from "../features/tabs/store";
import type { DocumentRef } from "../features/tabs/store";
import { libraryTransport } from "../lib/transport";
import { useLibraryUi } from "../stores/library-ui";

function OpenDocument({ workspaceId, documentId }: DocumentRef) {
  const t = useTranslation();
  const open = useLibraryUi((state) => state.backlinksOpen);
  const setOpen = useLibraryUi((state) => state.setBacklinksOpen);
  const [history, setHistory] = useState(false);
  const document = useQuery(
    documentQueryOptions(libraryTransport, workspaceId, documentId),
  );
  if (!document.data) return null;

  return (
    <div className="relative flex flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <NoteEditor key={documentId} document={document.data} />
      </div>
      {open && <BacklinksPanel workspaceId={workspaceId} documentId={documentId} />}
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
      {history && (
        <HistorySheet
          workspaceId={workspaceId}
          documentId={documentId}
          onClose={() => setHistory(false)}
        />
      )}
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

export function DocumentPage() {
  const { documentId } = useParams({ from: "/app/documents/$documentId" });
  const tab = useTabs((state) =>
    state.tabs.find((open) => open?.documentId === documentId),
  );
  // Tabs are not kept across reloads, so there is nothing to show without one.
  return tab ? <OpenDocument {...tab} /> : <Navigate to="/" />;
}
