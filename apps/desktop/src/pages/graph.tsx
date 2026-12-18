import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import { graphQueryOptions, useQuery, workspacesQueryOptions } from "@notium/query";
import { Empty, EmptyDescription } from "@notium/ui/components/empty";
import { Input } from "@notium/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@notium/ui/components/select";
import { Toggle } from "@notium/ui/components/toggle";
import { GraphView } from "../features/graph/components/graph-view";
import { buildGraph, kindColors, palettes, visibleGraph } from "../features/graph/graph";
import { useDark } from "../features/graph/use-dark";
import { useFolderColors, useOpenGraphNode } from "../features/graph/use-graph";
import { graphTab, useTabs } from "../features/tabs/store";
import { libraryTransport } from "../lib/transport";
import { useLibraryUi } from "../stores/library-ui";

function WorkspaceGraphView({ workspaceId }: { workspaceId: string }) {
  const t = useTranslation();
  const palette = palettes[useDark() ? "dark" : "light"];
  const data = useQuery(graphQueryOptions(libraryTransport, workspaceId));
  const { folders, colors } = useFolderColors(workspaceId);
  const show = useOpenGraphNode(workspaceId);
  const [search, setSearch] = useState("");
  const tags = useLibraryUi((state) => state.graphTags);
  const files = useLibraryUi((state) => state.graphFiles);
  const setTags = useLibraryUi((state) => state.setGraphTags);
  const setFiles = useLibraryUi((state) => state.setGraphFiles);

  const graph = useMemo(
    () =>
      data.data &&
      buildGraph(visibleGraph(data.data, { tags, files }), colors, palette.node),
    [data.data, colors, palette, tags, files],
  );
  if (!graph) return null;

  // Enter opens the first match of the search.
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const wanted = search.trim().toLowerCase();
    const match = data.data?.nodes.find(
      (node) =>
        wanted && graph?.hasNode(node.id) && node.title.toLowerCase().includes(wanted),
    );
    if (match) show(match.id, match.kind);
  }

  const used = new Set(data.data?.nodes.map((node) => node.folderId));
  const legend = folders?.filter((folder) => used.has(folder.id)) ?? [];

  return (
    <>
      {graph.order === 0 ? (
        <Empty className="absolute inset-0">
          <EmptyDescription>{t("graph.empty")}</EmptyDescription>
        </Empty>
      ) : (
        <GraphView graph={graph} palette={palette} search={search} onOpen={show} />
      )}
      <form onSubmit={submit} className="absolute top-3 right-3 flex w-60 flex-col gap-2">
        <Input
          type="search"
          className="bg-background"
          aria-label={t("graph.search")}
          placeholder={t("graph.search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="flex justify-end gap-1">
          <Toggle
            size="sm"
            variant="outline"
            className="bg-background"
            pressed={tags}
            onPressedChange={setTags}
          >
            <span
              className="size-2.5 rounded-full"
              style={{ background: kindColors.tag }}
            />
            {t("graph.tags")}
          </Toggle>
          <Toggle
            size="sm"
            variant="outline"
            className="bg-background"
            pressed={files}
            onPressedChange={setFiles}
          >
            <span
              className="size-2.5 rounded-full"
              style={{ background: kindColors.attachment }}
            />
            {t("graph.files")}
          </Toggle>
        </div>
      </form>
      {legend.length > 0 && (
        <ul className="absolute bottom-3 left-3 max-h-40 space-y-1 overflow-auto rounded-lg border bg-background/90 p-2 text-xs">
          {legend.map((folder) => (
            <li key={folder.id} className="flex items-center gap-2">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: colors.get(folder.id) }}
              />
              {folder.name}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function GraphPage() {
  const t = useTranslation();
  const openDocument = useTabs((state) => state.openDocument);
  const workspaces = useQuery(workspacesQueryOptions(libraryTransport));
  const chosen = useLibraryUi((state) => state.graphWorkspaceId);
  const choose = useLibraryUi((state) => state.setGraphWorkspaceId);
  const workspace =
    workspaces.data?.find((candidate) => candidate.id === chosen) ?? workspaces.data?.[0];

  // Reached by address or shortcut, the view still gets its tab.
  useEffect(() => openDocument(graphTab), [openDocument]);

  return (
    <div className="relative min-h-0 flex-1">
      {workspace && <WorkspaceGraphView key={workspace.id} workspaceId={workspace.id} />}
      {workspace && workspaces.data && workspaces.data.length > 1 && (
        <div className="absolute top-3 left-3">
          <Select
            value={workspace.id}
            onValueChange={(value) => typeof value === "string" && choose(value)}
          >
            <SelectTrigger aria-label={t("graph.workspace")} className="bg-background">
              <SelectValue>{workspace.name}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {workspaces.data.map((candidate) => (
                <SelectItem key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
