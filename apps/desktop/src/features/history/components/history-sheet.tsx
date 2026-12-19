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
import { Badge } from "@notium/ui/components/badge";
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

const changeMark = { unchanged: "", removed: "−", added: "+" } as const;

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

  const changes = comparison.data?.changes ?? [];
  const added = changes.filter((change) => change.kind === "added").length;
  const removed = changes.filter((change) => change.kind === "removed").length;

  return (
    <div className="flex min-h-0 flex-1 basis-0 flex-col gap-3 border-t p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {t("history.since")} {revision}
        </h3>
        {!isCanvas && comparison.data && (
          <div className="flex gap-1 tabular-nums">
            <Badge variant="secondary" className={changeStyle.added}>
              +{added}
            </Badge>
            <Badge variant="secondary" className="bg-destructive/15">
              −{removed}
            </Badge>
          </div>
        )}
      </div>
      {isCanvas ? (
        <CanvasComparison
          workspaceId={workspaceId}
          canvasId={documentId}
          revision={revision}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-lg border py-2 font-mono text-xs leading-5">
          {changes.map((change, index) => (
            // The lines of one comparison never reorder.
            // oxlint-disable-next-line react/no-array-index-key
            <div key={index} className={cn("flex px-2", changeStyle[change.kind])}>
              <span aria-hidden className="w-4 shrink-0 select-none">
                {changeMark[change.kind]}
              </span>
              <span className="min-h-5 min-w-0 break-words whitespace-pre-wrap">
                {change.text}
              </span>
            </div>
          ))}
        </div>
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
  const timeZone = preferences.data?.timeZone ?? undefined;
  const dayFormat = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone });
  const timeFormat = new Intl.DateTimeFormat(locale, { timeStyle: "medium", timeZone });
  const days = new Map<string, RevisionSummary[]>();
  for (const revision of sorted) {
    const day = dayFormat.format(new Date(revision.savedAt));
    days.set(day, [...(days.get(day) ?? []), revision]);
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="gap-0">
        <SheetHeader>
          <SheetTitle>{t("history.title")}</SheetTitle>
          <SheetDescription>{t("history.description")}</SheetDescription>
        </SheetHeader>
        {/* The list and the comparison split the height evenly once both show. */}
        <div className="min-h-0 flex-1 basis-0 overflow-auto px-4 pb-2">
          {[...days].map(([day, entries]) => (
            <section key={day} aria-label={day}>
              <h3 className="sticky top-0 bg-popover py-2 text-xs font-medium text-muted-foreground">
                {day}
              </h3>
              <ul className="space-y-0.5">
                {entries.map((revision) => (
                  <li key={revision.revision}>
                    <Button
                      type="button"
                      size="sm"
                      variant={revision.revision === selected ? "secondary" : "ghost"}
                      className="w-full justify-between"
                      disabled={revision.revision === current}
                      onClick={() => setSelected(revision.revision)}
                    >
                      <span className="tabular-nums">
                        {timeFormat.format(new Date(revision.savedAt))}
                      </span>
                      {revision.revision === current ? (
                        <Badge variant="outline">{t("history.current")}</Badge>
                      ) : (
                        <span className="text-xs font-normal text-muted-foreground">
                          {t("history.version")} {revision.revision}
                        </span>
                      )}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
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
