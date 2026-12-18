import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { foldersQueryOptions, useQuery } from "@notium/query";
import { libraryTransport } from "../../lib/transport";
import { useLibraryUi } from "../../stores/library-ui";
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

/** Opens the note or canvas behind a dot, or searches for its tag. */
export function useOpenGraphNode(workspaceId: string) {
  const navigate = useNavigate();
  const openDocument = useTabs((state) => state.openDocument);

  const setSearchQuery = useLibraryUi((state) => state.setSearchQuery);
  const setSearchOpen = useLibraryUi((state) => state.setSearchOpen);

  return (documentId: string, kind: string): void => {
    if (kind === "tag") {
      // The ID of a tag is its name in lowercase behind a `tag:` prefix.
      setSearchQuery(`#${documentId.slice("tag:".length)}`);
      setSearchOpen(true);
    }
    // Files have no screen of their own yet.
    if (kind !== "note" && kind !== "canvas") return;
    const tab = {
      kind: kind === "canvas" ? ("canvas" as const) : undefined,
      workspaceId,
      documentId,
    };
    openDocument(tab);
    void navigate(tabRoute(tab));
  };
}
