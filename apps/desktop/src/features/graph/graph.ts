import Graphology from "graphology";
import type { GraphNodeKind, WorkspaceGraph_Serialize } from "@notium/ipc";

/** WebGL cannot read the theme's CSS colors, so the drawing has its own. */
export const palettes = {
  light: {
    node: "#737373",
    faded: "#e5e5e5",
    edge: "#d4d4d4",
    activeEdge: "#525252",
    label: "#262626",
    backdrop: "#ffffff",
  },
  dark: {
    node: "#a3a3a3",
    faded: "#333333",
    edge: "#404040",
    activeEdge: "#d4d4d4",
    label: "#e5e5e5",
    backdrop: "#262626",
  },
} as const;

export type Palette = (typeof palettes)[keyof typeof palettes];

const folderColors = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#a855f7",
  "#ec4899",
];

/** Tags and files have their own colors, whatever folder uses them. */
export const kindColors: Partial<Record<GraphNodeKind, string>> = {
  tag: "#14b8a6",
  attachment: "#d97706",
};

/** The color of a folder, by its position among the workspace's folders. */
export function folderColor(index: number): string {
  return folderColors[index % folderColors.length] ?? "#737373";
}

/** A graph whose dots grow with their links, ready to be laid out. */
export function buildGraph(
  data: WorkspaceGraph_Serialize,
  colors: Map<string, string>,
  fallback: string,
): Graphology {
  const graph = new Graphology();
  data.nodes.forEach((node, index) => {
    // A spiral gives the layout distinct, repeatable starting points.
    const angle = index * 2.4;
    const radius = Math.sqrt(index + 1) * 10;
    graph.addNode(node.id, {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      label: node.title,
      kind: node.kind,
      color:
        kindColors[node.kind] ??
        ((node.folderId && colors.get(node.folderId)) || fallback),
    });
  });
  for (const { sourceId, targetId } of data.edges) {
    if (sourceId !== targetId && graph.hasNode(sourceId) && graph.hasNode(targetId)) {
      graph.mergeEdge(sourceId, targetId);
    }
  }
  graph.forEachNode((node) =>
    graph.setNodeAttribute(node, "size", 4 + Math.sqrt(graph.degree(node)) * 3),
  );
  return graph;
}

/** The part of a graph made of one item and the items linked with it. */
export function neighborhood(
  data: WorkspaceGraph_Serialize,
  id: string,
): WorkspaceGraph_Serialize {
  const ids = new Set([id]);
  for (const { sourceId, targetId } of data.edges) {
    if (sourceId === id) ids.add(targetId);
    if (targetId === id) ids.add(sourceId);
  }
  return {
    nodes: data.nodes.filter((node) => ids.has(node.id)),
    edges: data.edges.filter((edge) => ids.has(edge.sourceId) && ids.has(edge.targetId)),
  };
}

/** The graph without the kinds of node that are switched off. */
export function visibleGraph(
  data: WorkspaceGraph_Serialize,
  shown: { tags: boolean; files: boolean },
): WorkspaceGraph_Serialize {
  const nodes = data.nodes.filter(
    (node) =>
      (shown.tags || node.kind !== "tag") && (shown.files || node.kind !== "attachment"),
  );
  const ids = new Set(nodes.map((node) => node.id));
  return {
    nodes,
    edges: data.edges.filter((edge) => ids.has(edge.sourceId) && ids.has(edge.targetId)),
  };
}
