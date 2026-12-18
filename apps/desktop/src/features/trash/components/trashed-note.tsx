import { FileTextIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { DocumentSummary_Serialize } from "@notium/ipc";
import {
  purgeDocumentOptions,
  restoreDocumentOptions,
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
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@notium/ui/components/item";
import { libraryTransport } from "../../../lib/transport";

interface TrashedNoteProps {
  document: DocumentSummary_Serialize;
  workspaceName: string;
}

/** A deleted note that can be restored or removed for good. */
export function TrashedNote({ document, workspaceName }: TrashedNoteProps) {
  const t = useTranslation();
  const client = useQueryClient();
  const restore = useMutation(restoreDocumentOptions(libraryTransport, client));
  const purge = useMutation(purgeDocumentOptions(libraryTransport, client));
  const [confirming, setConfirming] = useState(false);
  const pending = restore.isPending || purge.isPending;
  const target = { workspaceId: document.workspaceId, documentId: document.id };

  return (
    <Item variant="outline">
      <ItemMedia variant="icon">
        <FileTextIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{document.title}</ItemTitle>
        <ItemDescription>{workspaceName}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => restore.mutate({ ...target, title: document.title })}
        >
          {t("trash.restore")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="destructive"
          disabled={pending}
          onClick={() => setConfirming(true)}
        >
          {t("trash.purge")}
        </Button>
      </ItemActions>
      {confirming && (
        <AlertDialog open onOpenChange={(open) => !pending && setConfirming(open)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("trash.purge")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("trash.purgeDescription").replace("{title}", document.title)}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>
                {t("library.cancel")}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={pending}
                onClick={() =>
                  purge.mutate(target, { onSuccess: () => setConfirming(false) })
                }
              >
                {t("trash.purge")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Item>
  );
}
