import { useTranslation } from "@notium/i18n/react";
import {
  documentsQueryOptions,
  useQueries,
  useQuery,
  workspacesQueryOptions,
} from "@notium/query";
import { Button } from "@notium/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@notium/ui/components/empty";
import { useCreateDocument } from "../features/library/use-create-document";
import { libraryTransport } from "../lib/transport";

export function HomePage() {
  const t = useTranslation();
  const { createDocument, isPending } = useCreateDocument();
  const workspaces = useQuery(workspacesQueryOptions(libraryTransport));
  const documents = useQueries({
    queries: (workspaces.data ?? []).map((workspace) =>
      documentsQueryOptions(libraryTransport, workspace.id),
    ),
  });
  const workspace = workspaces.data?.[0];

  // Wait for every list so the message never changes after it appears.
  if (!workspace || documents.some((query) => query.isPending)) return null;
  const hasDocuments = documents.some((query) => query.data?.length);

  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>
          {t(hasDocuments ? "library.noOpenDocument" : "library.noDocuments")}
        </EmptyTitle>
        <EmptyDescription>
          {t(
            hasDocuments ? "library.openOrCreateDocument" : "library.createFirstDocument",
          )}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          type="button"
          className="border-border bg-white text-neutral-900 hover:bg-white/90"
          disabled={isPending}
          onClick={() => createDocument(workspace.id)}
        >
          {t("library.createDocument")}
        </Button>
      </EmptyContent>
    </Empty>
  );
}
