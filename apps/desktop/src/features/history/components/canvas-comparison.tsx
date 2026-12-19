import { cn } from "cn";
import { useTranslation } from "@notium/i18n/react";
import type { CanvasContent_Serialize, CanvasNode_Serialize } from "@notium/ipc";
import {
  canvasQueryOptions,
  canvasRevisionQueryOptions,
  documentsQueryOptions,
  useQuery,
} from "@notium/query";
import { Badge } from "@notium/ui/components/badge";
import { libraryTransport } from "../../../lib/transport";

interface CanvasComparisonProps {
  workspaceId: string;
  canvasId: string;
  revision: number;
}

interface Change {
  id: string;
  kind: "added" | "removed" | "changed";
  node: CanvasNode_Serialize;
  details: Detail[];
}

type Detail = "edited" | "moved" | "resized" | "restyled";

/** What is different between two versions of one card. */
function differences(
  before: CanvasNode_Serialize,
  after: CanvasNode_Serialize,
): Detail[] {
  const details: Detail[] = [];
  if (JSON.stringify(before.content) !== JSON.stringify(after.content)) {
    details.push("edited");
  }
  if (before.x !== after.x || before.y !== after.y) details.push("moved");
  if (before.width !== after.width || before.height !== after.height) {
    details.push("resized");
  }
  if (before.color !== after.color || before.scale !== after.scale) {
    details.push("restyled");
  }
  return details;
}

/** The cards that differ between an older content and the current one. */
function changedCards(
  before: CanvasContent_Serialize,
  after: CanvasContent_Serialize,
): Change[] {
  const old = new Map(before.nodes.map((node) => [node.id, node]));
  const changes: Change[] = [];
  for (const node of after.nodes) {
    const previous = old.get(node.id);
    old.delete(node.id);
    if (!previous) changes.push({ id: node.id, kind: "added", node, details: [] });
    else if (JSON.stringify(previous) !== JSON.stringify(node)) {
      const details = differences(previous, node);
      changes.push({ id: node.id, kind: "changed", node, details });
    }
  }
  for (const node of old.values()) {
    changes.push({ id: node.id, kind: "removed", node, details: [] });
  }
  return changes;
}

const changeStyle = {
  added: "bg-green-500/15",
  removed: "bg-destructive/15",
  changed: "bg-muted",
} as const;

const kinds = ["added", "changed", "removed"] as const;

export function CanvasComparison({
  workspaceId,
  canvasId,
  revision,
}: CanvasComparisonProps) {
  const t = useTranslation();
  const old = useQuery(
    canvasRevisionQueryOptions(libraryTransport, workspaceId, canvasId, revision),
  );
  const current = useQuery(canvasQueryOptions(libraryTransport, workspaceId, canvasId));
  const notes = useQuery(documentsQueryOptions(libraryTransport, workspaceId));
  const loaded = old.data && current.data;
  const changes = loaded ? changedCards(old.data.content, current.data.content) : [];
  const connections =
    loaded &&
    JSON.stringify(old.data.content.edges) !== JSON.stringify(current.data.content.edges);

  function describe({ content }: CanvasNode_Serialize): string {
    if (content.type === "text") return content.text || t("canvas.textCard");
    if (content.type === "freeText") return content.text || t("canvas.text");
    if (content.type === "shape") return content.text || t(`canvas.${content.shape}`);
    if (content.type === "arrow") return t("canvas.arrow");
    if (content.type === "link") return content.url;
    if (content.type === "group") return content.label ?? t("canvas.groupCard");
    if (content.type === "attachment") return t("canvas.fileCard");
    if (content.type === "canvas") return t("canvas.canvasCard");
    return (
      notes.data?.find((note) => note.id === content.noteId)?.title ??
      t("canvas.unavailable")
    );
  }

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-auto rounded-lg border p-2 text-xs">
      {kinds.map((kind) => {
        const group = changes.filter((change) => change.kind === kind);
        if (group.length === 0) return null;
        return (
          <section key={kind} className="space-y-1">
            <h4 className="flex items-center gap-2 px-1 font-medium text-muted-foreground">
              {t(`history.${kind}`)}
              <Badge variant="secondary">{group.length}</Badge>
            </h4>
            <ul className="space-y-1">
              {group.map((change) => (
                <li
                  key={change.id}
                  className={cn("rounded-md px-2 py-1.5", changeStyle[kind])}
                >
                  <p className={cn("line-clamp-3", kind === "removed" && "line-through")}>
                    {describe(change.node)}
                  </p>
                  {change.details.length > 0 && (
                    <p className="text-muted-foreground">
                      {change.details
                        .map((detail) => t(`history.detail.${detail}`))
                        .join(" · ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {connections && <p className="px-1">{t("history.connections")}</p>}
      {loaded && changes.length === 0 && !connections && (
        <p className="px-1 text-muted-foreground">{t("history.noChanges")}</p>
      )}
    </div>
  );
}
