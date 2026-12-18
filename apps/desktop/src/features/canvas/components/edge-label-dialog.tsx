import { useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@notium/ui/components/dialog";
import { Input } from "@notium/ui/components/input";

interface EdgeLabelDialogProps {
  label: string;
  onSave(label: string): void;
  onClose(): void;
}

export function EdgeLabelDialog({ label, onSave, onClose }: EdgeLabelDialogProps) {
  const t = useTranslation();
  const [draft, setDraft] = useState(label);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSave(draft.trim());
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("canvas.editLabel")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Input
            aria-label={t("canvas.label")}
            placeholder={t("canvas.label")}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("library.cancel")}
            </Button>
            <Button type="submit">{t("library.save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
