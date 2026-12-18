import { useTranslation } from "@notium/i18n/react";
import {
  trashedWorkspacesQueryOptions,
  trashQueryOptions,
  useQueries,
  useQuery,
  workspacesQueryOptions,
} from "@notium/query";
import type { TrashKind } from "@notium/query";
import { Empty, EmptyDescription } from "@notium/ui/components/empty";
import { TrashedItem } from "../features/trash/components/trashed-item";
import type { Trashed } from "../features/trash/components/trashed-item";
import { libraryTransport } from "../lib/transport";

const kinds: readonly TrashKind[] = [
  "workspace",
  "folder",
  "note",
  "canvas",
  "attachment",
];

export function TrashPage() {
  const t = useTranslation();
  const workspaces = useQuery(workspacesQueryOptions(libraryTransport));
  const deleted = useQuery(trashedWorkspacesQueryOptions(libraryTransport));
  const trash = useQueries({
    queries: (workspaces.data ?? []).map((workspace) =>
      trashQueryOptions(libraryTransport, workspace.id),
    ),
  });
  if (!workspaces.data || !deleted.data || trash.some((query) => query.isPending)) {
    return null;
  }

  // What is inside a deleted workspace comes back with it, so it is not listed.
  const rows: { item: Trashed; detail: string }[] = deleted.data.map((workspace) => ({
    item: {
      kind: "workspace",
      id: workspace.id,
      workspaceId: workspace.id,
      title: workspace.name,
    },
    detail: t("trash.workspace"),
  }));
  workspaces.data.forEach((workspace, index) => {
    for (const entry of trash[index]?.data ?? []) {
      rows.push({
        item: Object.assign({ workspaceId: workspace.id }, entry),
        detail: workspace.name,
      });
    }
  });

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 px-8 py-10">
      <h1 className="text-2xl font-semibold">{t("trash.title")}</h1>
      {kinds.map((kind) => {
        const group = rows.filter((row) => row.item.kind === kind);
        if (group.length === 0) return null;
        return (
          <section key={kind} className="flex flex-col gap-2">
            <h2 className="text-sm font-medium text-muted-foreground">
              {t(`trash.${kind}s`)}
            </h2>
            {group.map(({ item, detail }) => (
              <TrashedItem key={item.id} item={item} detail={detail} />
            ))}
          </section>
        );
      })}
      {rows.length === 0 && (
        <Empty>
          <EmptyDescription>{t("trash.empty")}</EmptyDescription>
        </Empty>
      )}
    </section>
  );
}
