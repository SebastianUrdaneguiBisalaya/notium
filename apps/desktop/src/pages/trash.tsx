import { useTranslation } from "@notium/i18n/react";
import {
  trashQueryOptions,
  useQueries,
  useQuery,
  workspacesQueryOptions,
} from "@notium/query";
import { Empty, EmptyDescription } from "@notium/ui/components/empty";
import { TrashedNote } from "../features/trash/components/trashed-note";
import { libraryTransport } from "../lib/transport";

export function TrashPage() {
  const t = useTranslation();
  const workspaces = useQuery(workspacesQueryOptions(libraryTransport));
  const trash = useQueries({
    queries: (workspaces.data ?? []).map((workspace) =>
      trashQueryOptions(libraryTransport, workspace.id),
    ),
  });
  if (!workspaces.data || trash.some((query) => query.isPending)) return null;
  const notes = workspaces.data.flatMap((workspace, index) =>
    (trash[index]?.data ?? []).map((document) => ({ document, workspace })),
  );

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 px-8 py-10">
      <h1 className="text-2xl font-semibold">{t("trash.title")}</h1>
      {notes.map(({ document, workspace }) => (
        <TrashedNote
          key={document.id}
          document={document}
          workspaceName={workspace.name}
        />
      ))}
      {notes.length === 0 && (
        <Empty>
          <EmptyDescription>{t("trash.empty")}</EmptyDescription>
        </Empty>
      )}
    </section>
  );
}
