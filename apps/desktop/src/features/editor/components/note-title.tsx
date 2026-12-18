import { useTranslation } from "@notium/i18n/react";
import type { DocumentSummary_Serialize } from "@notium/ipc";
import { renameDocumentOptions, useMutation, useQueryClient } from "@notium/query";
import { Input } from "@notium/ui/components/input";
import { libraryTransport } from "../../../lib/transport";

export function NoteTitle({ summary }: { summary: DocumentSummary_Serialize }) {
  const t = useTranslation();
  const client = useQueryClient();
  const rename = useMutation(renameDocumentOptions(libraryTransport, client));

  function commit(input: HTMLInputElement): void {
    const title = input.value.trim();
    if (!title || title === summary.title) {
      input.value = summary.title;
      return;
    }
    rename.mutate(
      { workspaceId: summary.workspaceId, documentId: summary.id, title },
      // The saved title can differ from the typed one, for example with a counter.
      { onSuccess: (saved) => void (input.value = saved.summary.title) },
    );
  }

  return (
    <Input
      // Remounts when the title changes elsewhere, such as from its tab.
      key={summary.title}
      aria-label={t("library.documentName")}
      className="h-auto border-0 bg-transparent px-0 text-3xl font-bold focus-visible:ring-0 md:text-3xl dark:bg-transparent"
      defaultValue={summary.title}
      onBlur={(event) => commit(event.target)}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.currentTarget.value = summary.title;
        if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
      }}
    />
  );
}
