import { Link } from "@tanstack/react-router";
import { FileTextIcon } from "lucide-react";
import { useTranslation } from "@notium/i18n/react";
import {
  documentLinksQueryOptions,
  documentsQueryOptions,
  useQuery,
} from "@notium/query";
import { Button } from "@notium/ui/components/button";
import { Empty, EmptyDescription } from "@notium/ui/components/empty";
import { libraryTransport } from "../../../lib/transport";
import { useTabs } from "../../tabs/store";
import type { DocumentRef } from "../../tabs/store";

/** The notes that link to the open one. */
export function BacklinksPanel({ workspaceId, documentId }: DocumentRef) {
  const t = useTranslation();
  const openDocument = useTabs((state) => state.openDocument);
  const links = useQuery(
    documentLinksQueryOptions(libraryTransport, workspaceId, documentId),
  );
  const documents = useQuery(documentsQueryOptions(libraryTransport, workspaceId));
  // A note can link here several times; canvases have no screen to open yet.
  const sources = new Set(
    links.data?.incoming
      .filter((link) => link.sourceKind === "note")
      .map((link) => link.sourceId),
  );
  const notes = documents.data?.filter((document) => sources.has(document.id)) ?? [];

  return (
    <aside
      aria-label={t("backlinks.title")}
      className="flex w-60 shrink-0 flex-col gap-1 border-l px-2 pt-12 pb-4"
    >
      <h2 className="px-2 text-sm font-semibold">{t("backlinks.title")}</h2>
      {notes.map((note) => (
        <Button
          key={note.id}
          nativeButton={false}
          variant="ghost"
          className="justify-start"
          title={note.title}
          onClick={() => openDocument({ documentId: note.id, workspaceId })}
          render={<Link to="/documents/$documentId" params={{ documentId: note.id }} />}
        >
          <FileTextIcon />
          <span className="truncate">{note.title}</span>
        </Button>
      ))}
      {links.data && documents.data && notes.length === 0 && (
        <Empty className="flex-none p-2">
          <EmptyDescription>{t("backlinks.empty")}</EmptyDescription>
        </Empty>
      )}
    </aside>
  );
}
