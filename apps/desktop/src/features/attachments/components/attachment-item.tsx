import { FileIcon, FileImageIcon } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslation } from "@notium/i18n/react";
import type { Attachment_Serialize } from "@notium/ipc";
import {
  deleteAttachmentOptions,
  openExternallyOptions,
  useMutation,
  useQuery,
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
import { preferencesQuery } from "../../preferences/queries";

const image = /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i;
const units = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;

function formatSize(bytes: number, locale: string): string {
  let size = bytes;
  let unit = 0;
  while (size >= 1000 && unit < units.length - 1) {
    size /= 1000;
    unit += 1;
  }
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: units[unit],
    maximumFractionDigits: 1,
  }).format(size);
}

interface AttachmentItemProps {
  attachment: Attachment_Serialize;
  workspaceName: string;
}

export function AttachmentItem({ attachment, workspaceName }: AttachmentItemProps) {
  const t = useTranslation();
  const locale = useLocale();
  const client = useQueryClient();
  const preferences = useQuery(preferencesQuery);
  const open = useMutation(openExternallyOptions(libraryTransport));
  const remove = useMutation(deleteAttachmentOptions(libraryTransport, client));
  const [confirming, setConfirming] = useState(false);
  const target = {
    workspaceId: attachment.workspaceId,
    attachmentId: attachment.id,
  };
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: preferences.data?.timeZone ?? undefined,
  }).format(new Date(attachment.createdAt));
  const Icon = image.test(attachment.fileName) ? FileImageIcon : FileIcon;

  return (
    <Item variant="outline">
      <ItemMedia variant="icon">
        <Icon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{attachment.fileName}</ItemTitle>
        <ItemDescription>
          {workspaceName} · {formatSize(attachment.sizeBytes, locale)} · {date}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={open.isPending}
          onClick={() => open.mutate(target)}
        >
          {t("attachments.open")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="destructive"
          disabled={remove.isPending}
          onClick={() => setConfirming(true)}
        >
          {t("library.delete")}
        </Button>
      </ItemActions>
      {confirming && (
        <AlertDialog
          open
          onOpenChange={(next) => !remove.isPending && setConfirming(next)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("attachments.delete")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("attachments.deleteDescription").replace(
                  "{title}",
                  attachment.fileName,
                )}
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
                  remove.mutate(target, { onSuccess: () => setConfirming(false) })
                }
              >
                {t("library.delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Item>
  );
}
