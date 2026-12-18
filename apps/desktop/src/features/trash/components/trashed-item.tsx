import {
  FileTextIcon,
  FolderIcon,
  FrameIcon,
  LibraryIcon,
  PaperclipIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import {
  purgeItemOptions,
  restoreItemOptions,
  useMutation,
  useQueryClient,
} from "@notium/query";
import type { TrashKind } from "@notium/query";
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

const icons = {
  workspace: LibraryIcon,
  folder: FolderIcon,
  note: FileTextIcon,
  canvas: FrameIcon,
  attachment: PaperclipIcon,
} as const;

export interface Trashed {
  kind: TrashKind;
  id: string;
  workspaceId: string;
  title: string;
}

/** Something deleted that can be restored or removed for good. */
export function TrashedItem({ item, detail }: { item: Trashed; detail: string }) {
  const t = useTranslation();
  const client = useQueryClient();
  const restore = useMutation(restoreItemOptions(libraryTransport, client));
  const purge = useMutation(purgeItemOptions(libraryTransport, client));
  const [confirming, setConfirming] = useState(false);
  const pending = restore.isPending || purge.isPending;
  const Icon = icons[item.kind];
  const warning = {
    workspace: "trash.purgeWorkspace",
    folder: "trash.purgeFolder",
    note: "trash.purgeDescription",
    canvas: "trash.purgeDescription",
    attachment: "trash.purgeFile",
  } as const;

  return (
    <Item variant="outline">
      <ItemMedia variant="icon">
        <Icon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{item.title}</ItemTitle>
        <ItemDescription>{detail}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => restore.mutate(item)}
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
                {t(warning[item.kind]).replace("{title}", item.title)}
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
                  purge.mutate(item, { onSuccess: () => setConfirming(false) })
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
