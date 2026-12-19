import { MarkerType } from "@xyflow/react";
import type { Edge, Node } from "@xyflow/react";
import type {
  CanvasContent_Deserialize,
  CanvasContent_Serialize,
  EdgeEnd,
  NodeContent_Serialize,
  NodeSide,
} from "@notium/ipc";

export type CardNode = Node<
  {
    content: NodeContent_Serialize;
    color: string | null;
    /** How much the content is enlarged, in percent. */
    scale?: number | null;
    /** Set for an attachment that was already missing when the canvas opened. */
    unavailable?: boolean;
  },
  "card"
>;

export type CardEdge = Edge<{
  color: string | null;
  fromEnd: EdgeEnd | null;
  toEnd: EdgeEnd | null;
}>;

/** The preset colors of the JSON Canvas format, in its order. */
export const canvasColors = [
  ["1", "#ef4444"],
  ["2", "#f97316"],
  ["3", "#eab308"],
  ["4", "#22c55e"],
  ["5", "#06b6d4"],
  ["6", "#a855f7"],
] as const;

/** Whether something can be written in a node. */
export function hasText(
  content: NodeContent_Serialize,
): content is Extract<NodeContent_Serialize, { text: string }> {
  return "text" in content;
}

/** A preset number or a hex color, as CSS. */
export function cssColor(color: string | null): string | undefined {
  if (color === null) return undefined;
  return canvasColors.find(([preset]) => preset === color)?.[1] ?? color;
}

export function isSide(value: string | null | undefined): value is NodeSide {
  return value === "top" || value === "right" || value === "bottom" || value === "left";
}

/** The sides that face each other, for connections saved without them. */
function facingSides(from?: CardNode, to?: CardNode): [NodeSide, NodeSide] {
  if (!from || !to) return ["right", "left"];
  const x = to.position.x - from.position.x;
  const y = to.position.y - from.position.y;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? ["right", "left"] : ["left", "right"];
  return y > 0 ? ["bottom", "top"] : ["top", "bottom"];
}

/** How an edge looks, derived from its stored color and ends. */
export function styleEdge(edge: CardEdge): CardEdge {
  const color = cssColor(edge.data?.color ?? null);
  const arrow = { type: MarkerType.ArrowClosed, color };
  return {
    ...edge,
    style: { stroke: color },
    // JSON Canvas points at the destination unless told otherwise.
    markerStart: edge.data?.fromEnd === "arrow" ? arrow : undefined,
    markerEnd: edge.data?.toEnd === "none" ? undefined : arrow,
  };
}

export function toFlow(
  content: CanvasContent_Serialize,
  unavailable: string[] = [],
): {
  nodes: CardNode[];
  edges: CardEdge[];
} {
  const nodes = content.nodes.map((node): CardNode => ({
    id: node.id,
    type: "card",
    position: { x: node.x, y: node.y },
    width: node.width,
    height: node.height,
    // Groups stay behind the cards they surround.
    zIndex: node.content.type === "group" ? -1 : 0,
    data: {
      content: node.content,
      color: node.color,
      scale: node.scale,
      unavailable: node.content.type === "attachment" && unavailable.includes(node.id),
    },
  }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges = content.edges.map((edge) => {
    const [from, to] = facingSides(byId.get(edge.fromNode), byId.get(edge.toNode));
    return styleEdge({
      id: edge.id,
      source: edge.fromNode,
      target: edge.toNode,
      sourceHandle: edge.fromSide ?? from,
      targetHandle: edge.toSide ?? to,
      label: edge.label ?? undefined,
      data: { color: edge.color, fromEnd: edge.fromEnd, toEnd: edge.toEnd },
    });
  });
  return { nodes, edges };
}

export function fromFlow(
  nodes: CardNode[],
  edges: CardEdge[],
): CanvasContent_Deserialize {
  return {
    nodes: nodes.map((node) => ({
      id: node.id,
      x: Math.round(node.position.x),
      y: Math.round(node.position.y),
      width: Math.max(1, Math.round(node.width ?? 240)),
      height: Math.max(1, Math.round(node.height ?? 120)),
      color: node.data.color,
      scale: node.data.scale ?? null,
      content: node.data.content,
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      fromNode: edge.source,
      fromSide: isSide(edge.sourceHandle) ? edge.sourceHandle : null,
      fromEnd: edge.data?.fromEnd ?? null,
      toNode: edge.target,
      toSide: isSide(edge.targetHandle) ? edge.targetHandle : null,
      toEnd: edge.data?.toEnd ?? null,
      label: typeof edge.label === "string" && edge.label !== "" ? edge.label : null,
      color: edge.data?.color ?? null,
    })),
  };
}
