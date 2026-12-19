import type { ItemInstance } from "@headless-tree/core";
import { cn } from "cn";
import {
  ChevronRightIcon,
  FilePlusIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  FrameIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { Folder_Serialize } from "@notium/ipc";
import { deleteFolderOptions, useMutation, useQueryClient } from "@notium/query";
import type { ImportRequest } from "@notium/query";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@notium/ui/components/alert-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@notium/ui/components/context-menu";
import { SidebarMenuButton, SidebarMenuItem } from "@notium/ui/components/sidebar";
import { libraryTransport } from "../../../lib/transport";
import { ImportMenuItems } from "../../transfer/import-menu-items";
import { FolderDialog } from "./folder-dialog";
import type { TreeEntry } from "./workspace-tree";

interface FolderMenuItemProps {
  item: ItemInstance<TreeEntry>;
  folder: Folder_Serialize;
  indent: number;
  onCreateDocument(): void;
  onCreateCanvas(): void;
  onImport(request: ImportRequest): void;
  /** The notes and canvases inside the folder, at any depth. */
  itemIds: string[];
  /** Called after the folder and everything inside it went to the trash. */
  onDeleted(itemIds: string[]): void;
}

export function FolderMenuItem({
  item,
  folder,
  indent,
  onCreateDocument,
  onCreateCanvas,
  onImport,
  itemIds,
  onDeleted,
}: FolderMenuItemProps) {
  const t = useTranslation();
  const client = useQueryClient();
  const remove = useMutation(deleteFolderOptions(libraryTransport, client));
  const [dialog, setDialog] = useState<"create" | "rename" | "delete" | null>(null);
  const close = () => setDialog(null);
  const Icon = item.isExpanded() ? FolderOpenIcon : FolderIcon;

  return (
    <SidebarMenuItem>
      <ContextMenu>
        <ContextMenuTrigger>
          <SidebarMenuButton
            render={<button type="button" {...item.getProps()} />}
            style={{ paddingLeft: indent }}
            className={cn(item.isDragTarget() && "bg-sidebar-accent ring-1 ring-ring")}
            onKeyDown={(event) => {
              if (event.key === "F2") setDialog("rename");
              if (event.key === "Delete") setDialog("delete");
            }}
          >
            <ChevronRightIcon
              className={cn("transition-transform", item.isExpanded() && "rotate-90")}
            />
            <Icon />
            <span>{folder.name}</span>
          </SidebarMenuButton>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem
            onClick={() => {
              item.expand();
              onCreateDocument();
            }}
          >
            <FilePlusIcon />
            {t("library.createDocument")}
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              item.expand();
              onCreateCanvas();
            }}
          >
            <FrameIcon />
            {t("canvas.new")}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => setDialog("create")}>
            <FolderPlusIcon />
            {t("folders.new")}
          </ContextMenuItem>
          <ImportMenuItems
            folderId={folder.id}
            onImport={(request) => {
              item.expand();
              onImport(request);
            }}
          />
          <ContextMenuItem onClick={() => setDialog("rename")}>
            <PencilIcon />
            {t("library.rename")}
          </ContextMenuItem>
          <ContextMenuItem variant="destructive" onClick={() => setDialog("delete")}>
            <Trash2Icon />
            {t("library.delete")}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {dialog === "create" && (
        <FolderDialog
          workspaceId={folder.workspaceId}
          parentId={folder.id}
          onClose={() => {
            item.expand();
            close();
          }}
        />
      )}
      {dialog === "rename" && (
        <FolderDialog workspaceId={folder.workspaceId} folder={folder} onClose={close} />
      )}
      {dialog === "delete" && (
        <AlertDialog open onOpenChange={(open) => !open && !remove.isPending && close()}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("folders.delete")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("folders.deleteDescription").replace("{title}", folder.name)}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={remove.isPending}>
                {t("library.cancel")}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={remove.isPending}
                onClick={() =>
                  // This row leaves the tree before the deletion settles, and a
                  // callback given to `mutate` is dropped with it.
                  void remove
                    .mutateAsync({
                      workspaceId: folder.workspaceId,
                      folderId: folder.id,
                      itemIds,
                    })
                    // The mutation cache already reports the failure.
                    .then(
                      () => onDeleted(itemIds),
                      () => undefined,
                    )
                }
              >
                {t("library.delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </SidebarMenuItem>
  );
}
