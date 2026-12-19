import Graphology from "graphology";

/** The app's light drawing colors: WebGL cannot read the theme's CSS colors. */
export const palette = {
  node: "#737373",
  faded: "#e5e5e5",
  edge: "#d4d4d4",
  activeEdge: "#525252",
  label: "#262626",
  backdrop: "#ffffff",
};

export type Palette = typeof palette;

/** A graph whose dots grow with their links, ready to be laid out. */
export function buildGraph(
  titles: readonly string[],
  edges: readonly (readonly [number, number])[],
): Graphology {
  const graph = new Graphology();
  titles.forEach((title, index) => {
    const angle = index * 2.4;
    const radius = Math.sqrt(index + 1) * 10;
    graph.addNode(String(index), {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      label: title,
      color: palette.node,
    });
  });
  for (const [source, target] of edges) graph.mergeEdge(String(source), String(target));
  graph.forEachNode((node) =>
    graph.setNodeAttribute(node, "size", 4 + Math.sqrt(graph.degree(node)) * 3),
  );
  return graph;
}
