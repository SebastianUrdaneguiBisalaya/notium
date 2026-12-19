import { Maximize2Icon } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import { graphQueryOptions, useQuery } from "@notium/query";
import { Button } from "@notium/ui/components/button";
import { Empty, EmptyDescription } from "@notium/ui/components/empty";
import { Tooltip, TooltipContent, TooltipTrigger } from "@notium/ui/components/tooltip";
import { libraryTransport } from "../../../lib/transport";
import { useLibraryUi } from "../../../stores/library-ui";
import { buildGraph, neighborhood, palettes, visibleGraph } from "../graph";
import { useDark } from "../use-dark";
import { useFolderColors, useOpenGraphNode } from "../use-graph";
import { GraphDialog } from "./graph-dialog";
import { GraphView } from "./graph-view";

interface LocalGraphProps {
  workspaceId: string;
  /** The open note or canvas. */
  itemId: string;
}

/** The open item and what it is directly linked with. */
export function LocalGraph({ workspaceId, itemId }: LocalGraphProps) {
  const t = useTranslation();
  const palette = palettes[useDark() ? "dark" : "light"];
  const data = useQuery(graphQueryOptions(libraryTransport, workspaceId));
  const { colors } = useFolderColors(workspaceId);
  const open = useOpenGraphNode(workspaceId);
  const tags = useLibraryUi((state) => state.graphTags);
  const files = useLibraryUi((state) => state.graphFiles);
  const [expanded, setExpanded] = useState(false);

  const graph = useMemo(() => {
    if (!data.data) return undefined;
    const local = buildGraph(
      neighborhood(visibleGraph(data.data, { tags, files }), itemId),
      colors,
      palette.node,
    );
    local.forEachNode((node) => {
      // Big enough for every title to show, and the open one stands out.
      local.setNodeAttribute(node, "size", node === itemId ? 11 : 7);
    });
    return local;
  }, [data.data, itemId, colors, palette, tags, files]);

  if (!graph) return null;

  return (
    <section
      aria-label={t("graph.local")}
      className="relative min-h-0 flex-1 overflow-hidden rounded-lg border"
    >
      {graph.order > 1 ? (
        <>
          <GraphView graph={graph} palette={palette} search="" onOpen={open} />
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon-xs"
                  className="absolute top-2 right-2"
                  aria-label={t("graph.expand")}
                  onClick={() => setExpanded(true)}
                />
              }
            >
              <Maximize2Icon />
            </TooltipTrigger>
            <TooltipContent side="left">{t("graph.expand")}</TooltipContent>
          </Tooltip>
          {expanded && (
            <GraphDialog
              graph={graph}
              palette={palette}
              onClose={() => setExpanded(false)}
              onOpen={(id, kind) => {
                setExpanded(false);
                open(id, kind);
              }}
            />
          )}
        </>
      ) : (
        <Empty className="size-full p-3">
          <EmptyDescription className="text-xs">{t("graph.noLinks")}</EmptyDescription>
        </Empty>
      )}
    </section>
  );
}
