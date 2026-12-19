import type Graphology from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import ForceAtlas2Layout from "graphology-layout-forceatlas2/worker";
import { useEffect, useRef } from "react";
import { Sigma } from "sigma";
import type { Camera } from "sigma";
import type { Palette } from "../graph";

interface GraphViewProps {
  graph: Graphology;
  palette: Palette;
  /** Notes and canvases whose title contains this stay highlighted. */
  search: string;
  onOpen(id: string, kind: string): void;
  /** Room left around the dots, in pixels, so edge titles are not cut off. */
  padding?: number;
  /** Receives the camera, for zoom controls outside the graph. */
  onCamera?(camera: Camera | null): void;
}

/** Draws the graph with WebGL while a worker arranges it. */
export function GraphView({
  graph,
  palette,
  search,
  onOpen,
  onCamera,
  padding,
}: GraphViewProps) {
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
        ...(padding === undefined ? {} : { stagePadding: padding }),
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
    const ownCamera = view.getCamera();
    onCamera?.(ownCamera);

    // WebKit reports a trackpad pinch as gesture events, which Sigma does not read.
    const element = container.current;
    let pinchStart = ownCamera.ratio;
    function startPinch(event: Event): void {
      event.preventDefault();
      pinchStart = ownCamera.ratio;
    }
    function pinch(event: Event): void {
      event.preventDefault();
      if (!("scale" in event) || typeof event.scale !== "number") return;
      ownCamera.setState({
        ratio: ownCamera.getBoundedRatio(pinchStart / event.scale),
      });
    }
    element.addEventListener("gesturestart", startPinch);
    element.addEventListener("gesturechange", pinch);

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
      element.removeEventListener("gesturestart", startPinch);
      element.removeEventListener("gesturechange", pinch);
      onCamera?.(null);
      window.clearTimeout(stop);
      layout.kill();
      view.kill();
      sigma.current = null;
      hovered.current = null;
    };
  }, [graph, palette, onCamera, padding]);

  return <div ref={container} className="absolute inset-0" />;
}
