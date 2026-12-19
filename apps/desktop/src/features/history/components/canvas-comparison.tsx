import { cn } from "cn";
import { useTranslation } from "@notium/i18n/react";
import type { CanvasContent_Serialize, CanvasNode_Serialize } from "@notium/ipc";
import {
  canvasQueryOptions,
  canvasRevisionQueryOptions,
  documentsQueryOptions,
  useQuery,
} from "@notium/query";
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
    if (!previous) changes.push({ id: node.id, kind: "added", node });
    else if (JSON.stringify(previous) !== JSON.stringify(node)) {
      changes.push({ id: node.id, kind: "changed", node });
    }
  }
  for (const node of old.values()) {
    changes.push({ id: node.id, kind: "removed", node });
  }
  return changes;
}

const changeStyle = {
  added: "bg-green-500/15",
  removed: "bg-destructive/15 line-through",
  changed: "bg-muted",
} as const;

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
    <ul className="min-h-0 flex-1 space-y-1 overflow-auto rounded-lg border p-2 text-xs">
      {changes.map((change) => (
        <li
          key={change.id}
          className={cn("line-clamp-3 rounded-md px-2 py-1", changeStyle[change.kind])}
        >
          <span className="font-medium">{t(`history.${change.kind}`)}: </span>
          {describe(change.node)}
        </li>
      ))}
      {connections && <li className="px-2 py-1">{t("history.connections")}</li>}
      {loaded && changes.length === 0 && !connections && (
        <li className="px-2 py-1 text-muted-foreground">{t("history.noChanges")}</li>
      )}
    </ul>
  );
}
