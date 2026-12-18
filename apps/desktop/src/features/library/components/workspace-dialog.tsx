import { useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { Workspace } from "@notium/ipc";
import {
  createWorkspaceOptions,
  renameWorkspaceOptions,
  useMutation,
  useQueryClient,
} from "@notium/query";
import { Button } from "@notium/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@notium/ui/components/dialog";
import { Input } from "@notium/ui/components/input";
import { libraryTransport } from "../../../lib/transport";

interface WorkspaceDialogProps {
  workspace?: Workspace;
  open: boolean;
  onOpenChange(open: boolean): void;
}

export function WorkspaceDialog({ workspace, open, onOpenChange }: WorkspaceDialogProps) {
  const t = useTranslation();
  const client = useQueryClient();
  const [name, setName] = useState(workspace?.name ?? "");
  const create = useMutation(createWorkspaceOptions(libraryTransport, client));
  const rename = useMutation(renameWorkspaceOptions(libraryTransport, client));
  const pending = create.isPending || rename.isPending;

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || pending) return;
    if (workspace) {
      rename.mutate(
        { workspaceId: workspace.id, name: trimmed },
        { onSuccess: () => onOpenChange(false) },
      );
    } else {
      create.mutate(trimmed, { onSuccess: () => onOpenChange(false) });
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) {
          if (next) setName(workspace?.name ?? "");
          onOpenChange(next);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t(workspace ? "library.editWorkspace" : "library.createWorkspace")}
          </DialogTitle>
          <DialogDescription>{t("library.workspaceName")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Input
            aria-label={t("library.workspaceName")}
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={pending}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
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
