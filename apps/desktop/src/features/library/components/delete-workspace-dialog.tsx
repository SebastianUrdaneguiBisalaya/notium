import { useTranslation } from "@notium/i18n/react";
import type { Workspace_Serialize } from "@notium/ipc";
import { deleteWorkspaceOptions, useMutation, useQueryClient } from "@notium/query";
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
import { libraryTransport } from "../../../lib/transport";
import { useTabs } from "../../tabs/store";
import { useCloseTab } from "../../tabs/use-close-tab";

interface DeleteWorkspaceDialogProps {
  workspace: Workspace_Serialize;
  onClose(): void;
}

export function DeleteWorkspaceDialog({
  workspace,
  onClose,
}: DeleteWorkspaceDialogProps) {
  const t = useTranslation();
  const client = useQueryClient();
  const closeTab = useCloseTab();
  const remove = useMutation(deleteWorkspaceOptions(libraryTransport, client));

  function confirm(): void {
    // Read before deleting, because this component goes away with the workspace.
    const open = useTabs
      .getState()
      .tabs.filter((tab) => tab?.workspaceId === workspace.id);
    // The one on screen goes last, so its neighbor is a tab that stays.
    open.sort((a) => (a && window.location.hash.endsWith(a.documentId) ? 1 : -1));
    const itemIds = open.flatMap((tab) => (tab ? [tab.documentId] : []));
    remove.mutateAsync({ workspaceId: workspace.id, itemIds }).then(
      () => {
        for (const tab of open) if (tab) closeTab(tab.documentId);
        onClose();
        return null;
      },
      // The query client already reported the failure.
      () => null,
    );
  }

  return (
    <AlertDialog open onOpenChange={(next) => !next && !remove.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("library.deleteWorkspace")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("library.deleteWorkspaceDescription").replace("{title}", workspace.name)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>
            {t("library.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={confirm}
          >
            {t("library.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
