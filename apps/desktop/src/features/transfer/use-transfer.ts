import { useTranslation } from "@notium/i18n/react";
import type { ExportSummary, ImportSummary } from "@notium/ipc";
import { exportOptions, importOptions, useMutation, useQueryClient } from "@notium/query";
import type { ExportRequest, ImportRequest } from "@notium/query";
import { toast } from "@notium/ui/components/toast";
import { libraryTransport } from "../../lib/transport";

/** Imports into and exports from one workspace, reporting what was moved. */
export function useTransfer(workspaceId: string) {
  const t = useTranslation();
  const client = useQueryClient();
  const importing = useMutation(importOptions(libraryTransport, client, workspaceId));
  const exporting = useMutation(exportOptions(libraryTransport, workspaceId));

  function report(
    message: "transfer.imported" | "transfer.exported",
    summary: ImportSummary | ExportSummary,
  ): void {
    const title = t(message)
      .replace("{notes}", String(summary.notes))
      .replace("{canvases}", String(summary.canvases))
      .replace("{files}", String(summary.attachments))
      .replace("{directory}", "directory" in summary ? summary.directory : "");
    toast.add({ type: "success", title });
  }

  return {
    isPending: importing.isPending || exporting.isPending,
    importFrom(request: ImportRequest): void {
      // The promise resolves even if the menu that asked is gone by then.
      importing.mutateAsync(request).then(
        (summary) => summary && report("transfer.imported", summary),
        // The query client already reported the failure.
        () => null,
      );
    },
    exportTo(request: ExportRequest): void {
      exporting.mutateAsync(request).then(
        (summary) => summary && report("transfer.exported", summary),
        () => null,
      );
    },
  };
}
