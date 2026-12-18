import { cn } from "cn";
import { useState } from "react";
import { useLocale, useTranslation } from "@notium/i18n/react";
import type { RevisionSummary } from "@notium/ipc";
import {
  canvasRevisionsQueryOptions,
  restoreCanvasRevisionOptions,
  restoreRevisionOptions,
  revisionComparisonQueryOptions,
  revisionsQueryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@notium/query";
import { Button } from "@notium/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@notium/ui/components/sheet";
import { libraryTransport } from "../../../lib/transport";
import { preferencesQuery } from "../../preferences/queries";
import type { DocumentRef } from "../../tabs/store";
import { CanvasComparison } from "./canvas-comparison";

const changeStyle = {
  unchanged: "text-muted-foreground",
  removed: "bg-destructive/15 line-through",
  added: "bg-green-500/15",
} as const;

interface ComparisonProps extends DocumentRef {
  revision: number;
  current: number;
  onRestored(): void;
}

/** What changed between a revision and the current version, with the option to go back. */
function Comparison({
  kind,
  workspaceId,
  documentId,
  revision,
  current,
  onRestored,
}: ComparisonProps) {
  const t = useTranslation();
  const client = useQueryClient();
  const isCanvas = kind === "canvas";
  const comparison = useQuery({
    ...revisionComparisonQueryOptions(
      libraryTransport,
      workspaceId,
      documentId,
      revision,
      current,
    ),
    enabled: !isCanvas,
  });
  const restoreNote = useMutation(restoreRevisionOptions(libraryTransport, client));
  const restoreCanvas = useMutation(
    restoreCanvasRevisionOptions(libraryTransport, client),
  );
  const pending = restoreNote.isPending || restoreCanvas.isPending;

  function restore(): void {
    const done = { onSuccess: onRestored };
    if (isCanvas) {
      restoreCanvas.mutate({ workspaceId, canvasId: documentId, revision }, done);
    } else {
      restoreNote.mutate({ workspaceId, documentId, revision }, done);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 basis-0 flex-col gap-2 border-t p-4">
      {isCanvas ? (
        <CanvasComparison
          workspaceId={workspaceId}
          canvasId={documentId}
          revision={revision}
        />
      ) : (
        <pre className="min-h-0 flex-1 overflow-auto rounded-lg border p-2 text-xs whitespace-pre-wrap">
          {comparison.data?.changes.map((change, index) => (
            // The lines of one comparison never reorder.
            // oxlint-disable-next-line react/no-array-index-key
            <div key={index} className={cn("min-h-4", changeStyle[change.kind])}>
              {change.text}
            </div>
          ))}
        </pre>
      )}
      <Button type="button" disabled={pending} onClick={restore}>
        {t("history.restore")}
      </Button>
    </div>
  );
}

export function HistorySheet({
  kind,
  workspaceId,
  documentId,
  onClose,
}: DocumentRef & { onClose(): void }) {
  const t = useTranslation();
  const locale = useLocale();
  const preferences = useQuery(preferencesQuery);
  const revisions = useQuery(
    kind === "canvas"
      ? canvasRevisionsQueryOptions(libraryTransport, workspaceId, documentId)
      : revisionsQueryOptions(libraryTransport, workspaceId, documentId),
  );
  const [selected, setSelected] = useState<number | null>(null);
  const sorted = [...(revisions.data ?? [])];
  sorted.sort((a, b) => b.revision - a.revision);
  const current = sorted[0]?.revision;
  const format = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: preferences.data?.timeZone ?? undefined,
  });
  const label = (revision: RevisionSummary) =>
    `${revision.revision} · ${format.format(new Date(revision.savedAt))}`;

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="gap-0">
        <SheetHeader>
          <SheetTitle>{t("history.title")}</SheetTitle>
          <SheetDescription>{t("history.description")}</SheetDescription>
        </SheetHeader>
        {/* The list and the comparison split the height evenly once both show. */}
        <ul className="min-h-0 flex-1 basis-0 overflow-auto px-4 pb-2">
          {sorted.map((revision) => (
            <li key={revision.revision}>
              <Button
                type="button"
                size="sm"
                variant={revision.revision === selected ? "secondary" : "ghost"}
                className="w-full justify-start"
                disabled={revision.revision === current}
                onClick={() => setSelected(revision.revision)}
              >
                {label(revision)}
                {revision.revision === current && ` (${t("history.current")})`}
              </Button>
            </li>
          ))}
        </ul>
        {selected !== null && current !== undefined && (
          <Comparison
            kind={kind}
            workspaceId={workspaceId}
            documentId={documentId}
            revision={selected}
            current={current}
            onRestored={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
