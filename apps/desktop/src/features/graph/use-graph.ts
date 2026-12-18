import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { foldersQueryOptions, useQuery } from "@notium/query";
import { libraryTransport } from "../../lib/transport";
import { tabRoute } from "../tabs/route";
import { useTabs } from "../tabs/store";
import { folderColor } from "./graph";

/** The color of each folder of a workspace, and the folders themselves. */
export function useFolderColors(workspaceId: string) {
  const folders = useQuery(foldersQueryOptions(libraryTransport, workspaceId));
  const colors = useMemo(
    () => new Map(folders.data?.map((folder, index) => [folder.id, folderColor(index)])),
    [folders.data],
  );
  return { folders: folders.data, colors };
}

/** Opens the note or canvas behind a dot. */
export function useOpenGraphNode(workspaceId: string) {
  const navigate = useNavigate();
  const openDocument = useTabs((state) => state.openDocument);

  return (documentId: string, kind: string): void => {
    const tab = {
      kind: kind === "canvas" ? ("canvas" as const) : undefined,
      workspaceId,
      documentId,
    };
    openDocument(tab);
    void navigate(tabRoute(tab));
  };
}
