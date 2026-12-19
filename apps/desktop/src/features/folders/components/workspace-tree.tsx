import {
  dragAndDropFeature,
  hotkeysCoreFeature,
  syncDataLoaderFeature,
} from "@headless-tree/core";
import { useTree } from "@headless-tree/react";
import { cn } from "cn";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { Folder_Serialize } from "@notium/ipc";
import {
  canvasesQueryOptions,
  documentsQueryOptions,
  foldersQueryOptions,
  moveItemOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@notium/query";
import { SidebarMenu } from "@notium/ui/components/sidebar";
import { libraryTransport } from "../../../lib/transport";
import { libraryDragType } from "../../canvas/context";
import { DocumentMenuItem } from "../../library/components/document-menu-item";
import type { LibraryItem } from "../../library/components/document-menu-item";
import { useCreateCanvas, useCreateDocument } from "../../library/use-create-document";
import { useTabs } from "../../tabs/store";
import { useCloseTab } from "../../tabs/use-close-tab";
import { useTransfer } from "../../transfer/use-transfer";
import { FolderMenuItem } from "./folder-menu-item";

export type TreeEntry =
  | { kind: "root" }
  | { kind: "folder"; folder: Folder_Serialize }
  | { kind: "document"; document: LibraryItem & { folderId: string | null } };

const rootId = "root";
const root: TreeEntry = { kind: "root" };

/** The IDs of a folder and every folder below it. */
function subtree(folders: Folder_Serialize[], folderId: string): Set<string | null> {
  const ids = new Set<string | null>([folderId]);
  for (const id of ids) {
    for (const folder of folders) {
      if (folder.parentId === id) ids.add(folder.id);
    }
  }
  return ids;
}

interface WorkspaceTreeProps {
  workspaceId: string;
  /** The workspace row, which also takes drops that move items out of folders. */
  header: ReactNode;
}

export function WorkspaceTree({ workspaceId, header }: WorkspaceTreeProps) {
  const t = useTranslation();
  const client = useQueryClient();
  const documents = useQuery(documentsQueryOptions(libraryTransport, workspaceId));
  const folders = useQuery(foldersQueryOptions(libraryTransport, workspaceId));
  const canvases = useQuery(canvasesQueryOptions(libraryTransport, workspaceId));
  const move = useMutation(moveItemOptions(libraryTransport, client));
  const create = useCreateDocument();
  const transfer = useTransfer(workspaceId);
  const canvas = useCreateCanvas();
  const closeTab = useCloseTab();
  const [overRoot, setOverRoot] = useState(false);

  const entries = new Map<string, TreeEntry>();
  const children = new Map<string, string[]>();
  function add(parentId: string | null, id: string, entry: TreeEntry): void {
    entries.set(id, entry);
    const parent = parentId ?? rootId;
    const siblings = children.get(parent);
    if (siblings) siblings.push(id);
    else children.set(parent, [id]);
  }
  // Folders first, then notes and canvases, each by name.
  for (const folder of folders.data ?? []) {
    add(folder.parentId, folder.id, { kind: "folder", folder });
  }
  const sorted = [
    ...(documents.data ?? []),
    ...(canvases.data ?? []).map((summary) =>
      Object.assign({ kind: "canvas" as const }, summary),
    ),
  ];
  sorted.sort((a, b) => a.title.localeCompare(b.title));
  for (const document of sorted) {
    add(document.folderId, document.id, { kind: "document", document });
  }

  function moveTo(ids: string[], folderId: string | null): void {
    for (const id of ids) {
      const entry = entries.get(id);
      if (entry?.kind === "folder" && entry.folder.parentId !== folderId) {
        move.mutate({ workspaceId, kind: "folder", id, folderId });
      }
      if (entry?.kind === "document" && entry.document.folderId !== folderId) {
        const kind = entry.document.kind ?? "document";
        move.mutate({ workspaceId, kind, id, folderId });
      }
    }
  }

  const tree = useTree<TreeEntry>({
    rootItemId: rootId,
    getItemName: (item) => {
      const entry = item.getItemData();
      if (entry.kind === "folder") return entry.folder.name;
      return entry.kind === "document" ? entry.document.title : "";
    },
    isItemFolder: (item) => item.getItemData().kind !== "document",
    dataLoader: {
      getItem: (id) => entries.get(id) ?? root,
      getChildren: (id) => children.get(id) ?? [],
    },
    canReorder: false,
    // Lets the canvas take a note or canvas dropped on it.
    createForeignDragObject: (items) => {
      const entry = items[0]?.getItemData();
      const item = entry?.kind === "document" ? entry.document : undefined;
      return {
        format: item ? libraryDragType : "text/plain",
        data: item
          ? JSON.stringify({ workspaceId, kind: item.kind ?? "document", id: item.id })
          : "",
      };
    },
    canDrop: (items, target) =>
      target.item.isFolder() &&
      items.every(
        (item) =>
          item.getId() !== target.item.getId() &&
          !target.item.isDescendentOf(item.getId()),
      ),
    onDrop: (items, target) => {
      const id = target.item.getId();
      moveTo(
        items.map((item) => item.getId()),
        id === rootId ? null : id,
      );
    },
    features: [syncDataLoaderFeature, dragAndDropFeature, hotkeysCoreFeature],
  });

  // The tree caches its rows, so new data has to be announced.
  useEffect(() => {
    if (folders.data || documents.data || canvases.data) tree.rebuildTree();
  }, [tree, folders.data, documents.data, canvases.data]);

  function contentsOf(folderId: string): string[] {
    const ids = subtree(folders.data ?? [], folderId);
    return sorted
      .filter((document) => ids.has(document.folderId))
      .map((document) => document.id);
  }

  function closeDeleted(deleted: string[]): void {
    const open = new Set(useTabs.getState().tabs.map((tab) => tab?.documentId));
    const gone = deleted.filter((id) => open.has(id));
    // The one on screen goes last, so its neighbor is a tab that stays.
    gone.sort((a) => (window.location.hash.endsWith(a) ? 1 : -1));
    for (const id of gone) closeTab(id);
  }

  const items = tree.getItems();

  return (
    <>
      <div
        className={cn("rounded-md", overRoot && "bg-sidebar-accent ring-1 ring-ring")}
        onDragOver={(event) => {
          if (!tree.getState().dnd?.draggedItems) return;
          event.preventDefault();
          setOverRoot(true);
        }}
        onDragLeave={() => setOverRoot(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOverRoot(false);
          const dragged = tree.getState().dnd?.draggedItems ?? [];
          moveTo(
            dragged.map((item) => item.getId()),
            null,
          );
        }}
      >
        {header}
      </div>
      <SidebarMenu {...tree.getContainerProps()} className="gap-0.5">
        {items.map((item) => {
          const entry = item.getItemData();
          const indent = 8 + item.getItemMeta().level * 16;
          if (entry.kind === "folder") {
            return (
              <FolderMenuItem
                key={item.getId()}
                item={item}
                folder={entry.folder}
                indent={indent}
                onCreateDocument={() =>
                  create.createDocument(workspaceId, undefined, entry.folder.id)
                }
                onCreateCanvas={() => canvas.createCanvas(workspaceId, entry.folder.id)}
                onImport={transfer.importFrom}
                itemIds={contentsOf(entry.folder.id)}
                onDeleted={closeDeleted}
              />
            );
          }
          if (entry.kind !== "document") return null;
          return (
            <DocumentMenuItem
              key={item.getId()}
              document={entry.document}
              itemProps={item.getProps()}
              indent={indent}
            />
          );
        })}
      </SidebarMenu>
      {documents.isPending && (
        <p className="px-2 py-1 text-xs text-muted-foreground">…</p>
      )}
      {sorted.length === 0 && documents.data && folders.data?.length === 0 && (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          {t("library.noDocuments")}
        </p>
      )}
    </>
  );
}
