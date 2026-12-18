import { Link, useRouterState } from "@tanstack/react-router";
import { FileTextIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import type { ComponentProps, FormEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { DocumentSummary_Serialize } from "@notium/ipc";
import {
  deleteDocumentOptions,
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
import { useTabs } from "../../tabs/store";
import { useCloseTab } from "../../tabs/use-close-tab";

interface DocumentDialogProps {
  document: DocumentSummary_Serialize;
  onClose(): void;
}

function RenameDocumentDialog({ document, onClose }: DocumentDialogProps) {
  const t = useTranslation();
  const client = useQueryClient();
  const [title, setTitle] = useState(document.title);
  const rename = useMutation(renameDocumentOptions(libraryTransport, client));

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!title.trim() || rename.isPending) return;
    rename.mutate(
      { workspaceId: document.workspaceId, documentId: document.id, title },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !rename.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("library.renameDocument")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Input
            aria-label={t("library.documentName")}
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
  const remove = useMutation(deleteDocumentOptions(libraryTransport, client));

  function confirm(): void {
    remove.mutate(
      { workspaceId: document.workspaceId, documentId: document.id },
      {
        onSuccess: () => {
          closeTab(document.id);
          onClose();
        },
      },
    );
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && !remove.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("library.deleteDocument")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("library.deleteDocumentDescription").replace("{title}", document.title)}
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

/** A sidebar document that opens in a tab and offers its actions on right click. */
export function DocumentMenuItem({
  document,
  itemProps,
  indent,
}: {
  document: DocumentSummary_Serialize;
  /** The tree behavior of the row: focus, keyboard and dragging. */
  itemProps: ComponentProps<"a">;
  indent: number;
}) {
  const t = useTranslation();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const openDocument = useTabs((state) => state.openDocument);
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const close = () => setDialog(null);

  return (
    <SidebarMenuItem>
      <ContextMenu>
        <ContextMenuTrigger>
          <SidebarMenuButton
            render={
              <Link
                {...itemProps}
                to="/documents/$documentId"
                params={{ documentId: document.id }}
              />
            }
            style={{ paddingLeft: indent }}
            onKeyDown={(event) => {
              if (event.key === "F2") setDialog("rename");
              if (event.key === "Delete") setDialog("delete");
            }}
            isActive={pathname === `/documents/${document.id}`}
            onClick={(event) => {
              // A secondary click (including Control-click on macOS) only opens the menu.
              if (event.button !== 0 || event.ctrlKey) {
                event.preventDefault();
                return;
              }
              openDocument({
                documentId: document.id,
                workspaceId: document.workspaceId,
              });
            }}
          >
            <FileTextIcon />
            <span>{document.title}</span>
          </SidebarMenuButton>
        </ContextMenuTrigger>
        <ContextMenuContent>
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
      {dialog === "rename" && (
        <RenameDocumentDialog document={document} onClose={close} />
      )}
      {dialog === "delete" && (
        <DeleteDocumentDialog document={document} onClose={close} />
      )}
    </SidebarMenuItem>
  );
}
