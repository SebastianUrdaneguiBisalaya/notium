import { Link } from "@tanstack/react-router";
import { FileTextIcon, FrameIcon } from "lucide-react";
import { useTranslation } from "@notium/i18n/react";
import {
  canvasesQueryOptions,
  documentsQueryOptions,
  itemLinksQueryOptions,
  referencingCanvasesQueryOptions,
  useQuery,
} from "@notium/query";
import { Button } from "@notium/ui/components/button";
import { Empty, EmptyDescription } from "@notium/ui/components/empty";
import { libraryTransport } from "../../../lib/transport";
import { LocalGraph } from "../../graph/components/local-graph";
import type { LibraryItem } from "../../library/components/document-menu-item";
import { tabRoute } from "../../tabs/route";
import { useTabs } from "../../tabs/store";
import type { DocumentRef } from "../../tabs/store";

/** The notes and canvases that link to the open one, or show it as a card. */
export function BacklinksPanel({ kind, workspaceId, documentId }: DocumentRef) {
  const t = useTranslation();
  const openDocument = useTabs((state) => state.openDocument);
  const itemKind = kind === "canvas" ? "canvas" : "note";
  const links = useQuery(
    itemLinksQueryOptions(libraryTransport, workspaceId, documentId, itemKind),
  );
  const embedding = useQuery(
    referencingCanvasesQueryOptions(libraryTransport, workspaceId, documentId, itemKind),
  );
  const documents = useQuery(documentsQueryOptions(libraryTransport, workspaceId));
  const canvases = useQuery(canvasesQueryOptions(libraryTransport, workspaceId));

  // The same item can link here several times, and in more than one way.
  const sources = new Set([
    ...(links.data?.incoming.map((link) => link.sourceId) ?? []),
    ...(embedding.data?.map((canvas) => canvas.id) ?? []),
  ]);
  sources.delete(documentId);
  const items: LibraryItem[] = [
    ...(documents.data ?? []),
    ...(canvases.data ?? []).map((canvas) =>
      Object.assign({ kind: "canvas" as const }, canvas),
    ),
  ].filter((item) => sources.has(item.id));
  const loaded = links.data && embedding.data && documents.data && canvases.data;

  return (
    <aside
      aria-label={t("backlinks.title")}
      className="flex w-64 shrink-0 flex-col gap-1 border-l px-2 pt-12 pb-4"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-1">
        <h2 className="px-2 text-sm font-semibold">{t("graph.links")}</h2>
        <LocalGraph workspaceId={workspaceId} itemId={documentId} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1">
        <h2 className="px-2 pt-2 text-sm font-semibold">{t("backlinks.title")}</h2>
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-auto">
          {items.map((item) => {
            const tab = { kind: item.kind, documentId: item.id, workspaceId };
            const Icon = tab.kind === "canvas" ? FrameIcon : FileTextIcon;
            return (
              <Button
                key={item.id}
                nativeButton={false}
                variant="ghost"
                className="justify-start"
                title={item.title}
                onClick={() => openDocument(tab)}
                render={<Link {...tabRoute(tab)} />}
              >
                <Icon />
                <span className="truncate">{item.title}</span>
              </Button>
            );
          })}
          {loaded && items.length === 0 && (
            <Empty className="rounded-lg border border-solid p-3">
              <EmptyDescription className="text-xs">
                {t("backlinks.empty")}
              </EmptyDescription>
            </Empty>
          )}
        </div>
      </div>
    </aside>
  );
}
