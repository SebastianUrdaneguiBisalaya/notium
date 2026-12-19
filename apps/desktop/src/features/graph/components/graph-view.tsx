import type Graphology from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import ForceAtlas2Layout from "graphology-layout-forceatlas2/worker";
import { useEffect, useRef } from "react";
import { Sigma } from "sigma";
import type { Palette } from "../graph";

interface GraphViewProps {
  graph: Graphology;
  palette: Palette;
  /** Notes and canvases whose title contains this stay highlighted. */
  search: string;
  onOpen(id: string, kind: string): void;
}

/** Draws the graph with WebGL while a worker arranges it. */
export function GraphView({ graph, palette, search, onOpen }: GraphViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const sigma = useRef<Sigma | null>(null);
  const hovered = useRef<string | null>(null);
  const query = useRef(search);
  const open = useRef(onOpen);

  useEffect(() => {
    open.current = onOpen;
  }, [onOpen]);

  useEffect(() => {
    query.current = search.trim().toLowerCase();
    sigma.current?.refresh();
  }, [search]);

  useEffect(() => {
    if (!container.current) return;

    /** Whether a dot stands out, given the pointer and the search. */
    function relevant(key: string, label: unknown): boolean {
      const pointed = hovered.current;
      if (pointed) return key === pointed || graph.areNeighbors(pointed, key);
      return !query.current || String(label).toLowerCase().includes(query.current);
    }

    const view = new Sigma(graph, container.current, {
      settings: {
        labelRenderedSizeThreshold: 6,
        allowInvalidContainer: true,
        // Dot sizes are pixels; in graph units, two linked dots fill the whole view.
        itemSizesReference: "screen",
      },
      nodeReducer: (key, data, attributes) => {
        const shown = relevant(key, attributes.label);
        const focused = shown && (hovered.current !== null || query.current !== "");
        return {
          ...data,
          color: shown ? data.color : palette.faded,
          labelColor: palette.label,
          backdropColor: palette.backdrop,
          labelVisibility: !shown ? "hidden" : focused ? "visible" : "auto",
        };
      },
      edgeReducer: (key, data) => {
        const pointed = hovered.current;
        const active = pointed !== null && graph.extremities(key).includes(pointed);
        return {
          ...data,
          color: active ? palette.activeEdge : palette.edge,
          visibility: pointed && !active ? "hidden" : "visible",
        };
      },
    });
    sigma.current = view;

    view.on("enterNode", ({ node }) => {
      hovered.current = node;
      view.refresh();
    });
    view.on("leaveNode", () => {
      hovered.current = null;
      view.refresh();
    });
    view.on("clickNode", ({ node }) =>
      open.current(node, String(graph.getNodeAttribute(node, "kind"))),
    );

    const layout = new ForceAtlas2Layout(graph, {
      settings: forceAtlas2.inferSettings(graph),
    });
    layout.start();
    // Larger graphs need longer to settle; none keeps running forever.
    const stop = window.setTimeout(
      () => layout.stop(),
      Math.min(2000 + graph.order * 5, 15_000),
    );

    return () => {
      window.clearTimeout(stop);
      layout.kill();
      view.kill();
      sigma.current = null;
      hovered.current = null;
    };
  }, [graph, palette]);

  return <div ref={container} className="absolute inset-0" />;
}
