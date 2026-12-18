import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import {
  attachmentsQueryOptions,
  useQueries,
  useQuery,
  workspacesQueryOptions,
} from "@notium/query";
import { Empty, EmptyDescription } from "@notium/ui/components/empty";
import { Input } from "@notium/ui/components/input";
import { AttachmentItem } from "../features/attachments/components/attachment-item";
import { libraryTransport } from "../lib/transport";

export function AttachmentsPage() {
  const t = useTranslation();
  const [search, setSearch] = useState("");
  const workspaces = useQuery(workspacesQueryOptions(libraryTransport));
  const lists = useQueries({
    queries: (workspaces.data ?? []).map((workspace) =>
      attachmentsQueryOptions(libraryTransport, workspace.id),
    ),
  });
  if (!workspaces.data || lists.some((query) => query.isPending)) return null;
  const all = workspaces.data.flatMap((workspace, index) =>
    (lists[index]?.data ?? []).map((attachment) => ({ attachment, workspace })),
  );
  const wanted = search.trim().toLowerCase();
  const shown = all.filter(({ attachment }) =>
    attachment.fileName.toLowerCase().includes(wanted),
  );

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 px-8 py-10">
      <h1 className="text-2xl font-semibold">{t("attachments.title")}</h1>
      {all.length > 0 && (
        <Input
          type="search"
          aria-label={t("attachments.search")}
          placeholder={t("attachments.search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      )}
      {shown.map(({ attachment, workspace }) => (
        <AttachmentItem
          key={attachment.id}
          attachment={attachment}
          workspaceName={workspace.name}
        />
      ))}
      {shown.length === 0 && (
        <Empty>
          <EmptyDescription>
            {t(all.length === 0 ? "attachments.empty" : "canvas.nothingFound")}
          </EmptyDescription>
        </Empty>
      )}
    </section>
  );
}
