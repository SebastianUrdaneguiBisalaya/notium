import { useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { Folder_Serialize } from "@notium/ipc";
import {
  createFolderOptions,
  renameFolderOptions,
  useMutation,
  useQueryClient,
} from "@notium/query";
import { Button } from "@notium/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@notium/ui/components/dialog";
import { Input } from "@notium/ui/components/input";
import { libraryTransport } from "../../../lib/transport";

interface FolderDialogProps {
  workspaceId: string;
  /** The folder to rename. Without one, a folder is created. */
  folder?: Folder_Serialize;
  /** Where to create the folder; the workspace root if null. */
  parentId?: string | null;
  onClose(): void;
}

export function FolderDialog({
  workspaceId,
  folder,
  parentId = null,
  onClose,
}: FolderDialogProps) {
  const t = useTranslation();
  const client = useQueryClient();
  const [name, setName] = useState(folder?.name ?? "");
  const create = useMutation(createFolderOptions(libraryTransport, client));
  const rename = useMutation(renameFolderOptions(libraryTransport, client));
  const pending = create.isPending || rename.isPending;

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!name.trim() || pending) return;
    if (folder) {
      rename.mutate({ workspaceId, folderId: folder.id, name }, { onSuccess: onClose });
    } else {
      create.mutate({ workspaceId, parentId, name }, { onSuccess: onClose });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(folder ? "folders.rename" : "folders.new")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Input
            aria-label={t("folders.name")}
            placeholder={t("folders.name")}
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={pending}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              {t("library.cancel")}
            </Button>
            <Button type="submit" disabled={!name.trim() || pending}>
              {t(pending ? "library.saving" : "library.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
