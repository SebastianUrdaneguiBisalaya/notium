import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import {
  foldersQueryOptions,
  graphQueryOptions,
  useQuery,
  workspacesQueryOptions,
} from "@notium/query";
import { Empty, EmptyDescription } from "@notium/ui/components/empty";
import { Input } from "@notium/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@notium/ui/components/select";
import { GraphView } from "../features/graph/components/graph-view";
import { buildGraph, folderColor, palettes } from "../features/graph/graph";
import { useDark } from "../features/graph/use-dark";
import { tabRoute } from "../features/tabs/route";
import { graphTab, useTabs } from "../features/tabs/store";
import { libraryTransport } from "../lib/transport";
import { useLibraryUi } from "../stores/library-ui";

function WorkspaceGraphView({ workspaceId }: { workspaceId: string }) {
  const t = useTranslation();
  const navigate = useNavigate();
  const openDocument = useTabs((state) => state.openDocument);
  const palette = palettes[useDark() ? "dark" : "light"];
  const data = useQuery(graphQueryOptions(libraryTransport, workspaceId));
  const folders = useQuery(foldersQueryOptions(libraryTransport, workspaceId));
  const [search, setSearch] = useState("");

  const colors = useMemo(
    () => new Map(folders.data?.map((folder, index) => [folder.id, folderColor(index)])),
    [folders.data],
  );
  const graph = useMemo(
    () => data.data && buildGraph(data.data, colors, palette.node),
    [data.data, colors, palette],
  );
  if (!graph) return null;

  function show(documentId: string, kind: string): void {
    const tab = {
      kind: kind === "canvas" ? ("canvas" as const) : undefined,
      workspaceId,
      documentId,
    };
    openDocument(tab);
    void navigate(tabRoute(tab));
  }

  // Enter opens the first match of the search.
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const wanted = search.trim().toLowerCase();
    const match = data.data?.nodes.find(
      (node) => wanted && node.title.toLowerCase().includes(wanted),
    );
    if (match) show(match.id, match.kind);
  }

  const used = new Set(data.data?.nodes.map((node) => node.folderId));
  const legend = folders.data?.filter((folder) => used.has(folder.id)) ?? [];

  return (
    <>
      {graph.order === 0 ? (
        <Empty className="absolute inset-0">
          <EmptyDescription>{t("graph.empty")}</EmptyDescription>
        </Empty>
      ) : (
        <GraphView graph={graph} palette={palette} search={search} onOpen={show} />
      )}
      <form onSubmit={submit} className="absolute top-3 right-3 w-60">
        <Input
          type="search"
          className="bg-background"
          aria-label={t("graph.search")}
          placeholder={t("graph.search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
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
