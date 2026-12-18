import { Navigate, useParams } from "@tanstack/react-router";
import { documentQueryOptions, useQuery } from "@notium/query";
import { ItemFrame } from "../components/item-frame";
import { NoteEditor } from "../features/editor/components/note-editor";
import { useTabs } from "../features/tabs/store";
import type { DocumentRef } from "../features/tabs/store";
import { libraryTransport } from "../lib/transport";

function OpenDocument(item: DocumentRef) {
  const document = useQuery(
    documentQueryOptions(libraryTransport, item.workspaceId, item.documentId),
  );
  if (!document.data) return null;

  return (
    <ItemFrame item={item}>
      <div className="flex min-w-0 flex-1 flex-col">
        <NoteEditor key={item.documentId} document={document.data} />
      </div>
    </ItemFrame>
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
