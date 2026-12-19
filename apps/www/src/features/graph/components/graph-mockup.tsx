import { useMemo } from "react";
import { useTranslation } from "@notium/i18n/react";
import { MockupFrame } from "../../../components/mockup-frame";
import { notes } from "../../app-preview/notes";
import { buildGraph, palette } from "../graph";
import { LazyGraphView } from "./lazy-graph-view";

const edges = [
  [0, 1],
  [0, 2],
  [0, 3],
  [1, 2],
  [1, 5],
  [0, 6],
  [3, 4],
  [5, 0],
] as const;

const ignore = () => undefined;

export function GraphMockup() {
  const t = useTranslation();
  const graph = useMemo(
    () =>
      buildGraph(
        [...notes.map((note) => t(note.title)), t("www.app.architecture")],
        edges,
      ),
    [t],
  );
  return (
    <MockupFrame className="h-80">
      <LazyGraphView
        graph={graph}
        palette={palette}
        search=""
        onOpen={ignore}
        padding={40}
      />
    </MockupFrame>
  );
}
