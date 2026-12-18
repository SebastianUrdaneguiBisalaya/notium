import { Link, useRouterState } from "@tanstack/react-router";
import {
  FileOutputIcon,
  FileTextIcon,
  FrameIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import type { ComponentProps, FormEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import {
  deleteCanvasOptions,
  deleteDocumentOptions,
  renameCanvasOptions,
  renameDocumentOptions,
  useMutation,
  useQueryClient,
} from "@notium/query";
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
import { Button } from "@notium/ui/components/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@notium/ui/components/context-menu";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@notium/ui/components/dialog";
import { Input } from "@notium/ui/components/input";
import { SidebarMenuButton, SidebarMenuItem } from "@notium/ui/components/sidebar";
import { libraryTransport } from "../../../lib/transport";
import { tabPath, tabRoute } from "../../tabs/route";
import { useTabs } from "../../tabs/store";
import { useCloseTab } from "../../tabs/use-close-tab";
import { useTransfer } from "../../transfer/use-transfer";

/** A note or a canvas listed in the sidebar. */
export interface LibraryItem {
  kind?: "canvas";
  id: string;
  workspaceId: string;
  title: string;
}

interface DocumentDialogProps {
  document: LibraryItem;
  onClose(): void;
}

function RenameDocumentDialog({ document, onClose }: DocumentDialogProps) {
  const t = useTranslation();
  const client = useQueryClient();
  const [title, setTitle] = useState(document.title);
  const renameNote = useMutation(renameDocumentOptions(libraryTransport, client));
  const renameCanvas = useMutation(renameCanvasOptions(libraryTransport, client));
  const isCanvas = document.kind === "canvas";
  const rename = isCanvas ? renameCanvas : renameNote;

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!title.trim() || rename.isPending) return;
    const { workspaceId, id } = document;
    if (isCanvas) {
      renameCanvas.mutate({ workspaceId, canvasId: id, title }, { onSuccess: onClose });
    } else {
      renameNote.mutate({ workspaceId, documentId: id, title }, { onSuccess: onClose });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !rename.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t(isCanvas ? "canvas.rename" : "library.renameDocument")}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Input
            aria-label={t(isCanvas ? "canvas.name" : "library.documentName")}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={rename.isPending}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={rename.isPending}
            >
              {t("library.cancel")}
            </Button>
            <Button type="submit" disabled={!title.trim() || rename.isPending}>
              {t(rename.isPending ? "library.saving" : "library.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDocumentDialog({ document, onClose }: DocumentDialogProps) {
  const t = useTranslation();
  const client = useQueryClient();
  const closeTab = useCloseTab();
  const removeNote = useMutation(deleteDocumentOptions(libraryTransport, client));
  const removeCanvas = useMutation(deleteCanvasOptions(libraryTransport, client));
  const isCanvas = document.kind === "canvas";
  const remove = isCanvas ? removeCanvas : removeNote;

  function confirm(): void {
    const { workspaceId, id } = document;
    const done = {
      onSuccess: () => {
        closeTab(id);
        onClose();
      },
    };
    if (isCanvas) removeCanvas.mutate({ workspaceId, canvasId: id }, done);
    else removeNote.mutate({ workspaceId, documentId: id }, done);
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && !remove.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t(isCanvas ? "canvas.delete" : "library.deleteDocument")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(
              isCanvas ? "canvas.deleteDescription" : "library.deleteDocumentDescription",
            ).replace("{title}", document.title)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>
            {t("library.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={confirm}
            disabled={remove.isPending}
          >
            {t("library.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A sidebar note or canvas that opens in a tab and offers its actions on right click. */
export function DocumentMenuItem({
  document,
  itemProps,
  indent,
}: {
  document: LibraryItem;
  /** The tree behavior of the row: focus, keyboard and dragging. */
  itemProps: ComponentProps<"a">;
  indent: number;
}) {
  const t = useTranslation();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const openDocument = useTabs((state) => state.openDocument);
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const close = () => setDialog(null);
  const transfer = useTransfer(document.workspaceId);
  const tab = {
    kind: document.kind,
    documentId: document.id,
    workspaceId: document.workspaceId,
  };
  const Icon = document.kind === "canvas" ? FrameIcon : FileTextIcon;

  return (
    <SidebarMenuItem>
      <ContextMenu>
        <ContextMenuTrigger>
          <SidebarMenuButton
            render={<Link {...itemProps} {...tabRoute(tab)} />}
            style={{ paddingLeft: indent }}
            onKeyDown={(event) => {
              if (event.key === "F2") setDialog("rename");
              if (event.key === "Delete") setDialog("delete");
            }}
            isActive={pathname === tabPath(tab)}
            onClick={(event) => {
              // A secondary click (including Control-click on macOS) only opens the menu.
              if (event.button !== 0 || event.ctrlKey) {
                event.preventDefault();
                return;
              }
              openDocument(tab);
            }}
          >
            <Icon />
            <span>{document.title}</span>
          </SidebarMenuButton>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onClick={() => setDialog("rename")}>
            <PencilIcon />
            {t("library.rename")}
          </ContextMenuItem>
          <ContextMenuItem
            disabled={transfer.isPending}
            onClick={() =>
              transfer.exportTo({
                kind: document.kind === "canvas" ? "canvas" : "note",
                id: document.id,
              })
            }
          >
            <FileOutputIcon />
            {t("transfer.export")}
          </ContextMenuItem>
          <ContextMenuItem variant="destructive" onClick={() => setDialog("delete")}>
            <Trash2Icon />
            {t("library.delete")}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {dialog === "rename" && (
        <RenameDocumentDialog document={document} onClose={close} />
      )}
      {dialog === "delete" && (
        <DeleteDocumentDialog document={document} onClose={close} />
      )}
    </SidebarMenuItem>
  );
}
