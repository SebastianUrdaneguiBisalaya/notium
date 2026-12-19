import { useMemo } from "react";
import { useTranslation } from "@notium/i18n/react";
import { notes } from "../../app-preview/notes";
import { buildGraph, palette } from "../graph";
import { LazyGraphView } from "./lazy-graph-view";

const edges = [
  [0, 1],
  [0, 2],
  [0, 3],
] as const;

const ignore = () => undefined;

/** The open note and what it is linked with. */
export function LocalGraph() {
  const t = useTranslation();
  const graph = useMemo(
    () =>
      buildGraph(
        notes.slice(0, 4).map((note) => t(note.title)),
        edges,
      ),
    [t],
  );
  return (
    <section
      aria-label={t("graph.local")}
      className="relative min-h-0 flex-1 overflow-hidden rounded-lg border"
    >
      <LazyGraphView
        graph={graph}
        palette={palette}
        search=""
        onOpen={ignore}
        padding={50}
      />
    </section>
  );
}
