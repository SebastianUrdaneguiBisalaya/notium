import { Navigate, useParams } from "@tanstack/react-router";
import { documentQueryOptions, useQuery } from "@notium/query";
import { NoteEditor } from "../features/editor/components/note-editor";
import { useTabs } from "../features/tabs/store";
import type { DocumentRef } from "../features/tabs/store";
import { libraryTransport } from "../lib/transport";

function OpenDocument({ workspaceId, documentId }: DocumentRef) {
  const document = useQuery(
    documentQueryOptions(libraryTransport, workspaceId, documentId),
  );
  return document.data ? <NoteEditor key={documentId} document={document.data} /> : null;
}

export function DocumentPage() {
  const { documentId } = useParams({ from: "/app/documents/$documentId" });
  const tab = useTabs((state) =>
    state.tabs.find((open) => open?.documentId === documentId),
  );
  // Tabs are not kept across reloads, so there is nothing to show without one.
  return tab ? <OpenDocument {...tab} /> : <Navigate to="/" />;
}
