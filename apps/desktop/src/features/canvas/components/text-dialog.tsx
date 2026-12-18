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

interface TextDialogProps {
  title: string;
  label: string;
  value: string;
  /** Whether an empty value can be saved, to clear it. */
  optional?: boolean;
  onSave(value: string): void;
  onClose(): void;
}

/** Asks for one line of text. */
export function TextDialog({
  title,
  label,
  value,
  optional,
  onSave,
  onClose,
}: TextDialogProps) {
  const t = useTranslation();
  const [draft, setDraft] = useState(value);
  const valid = optional || draft.trim() !== "";

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!valid) return;
    onSave(draft.trim());
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Input
            aria-label={label}
            placeholder={label}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("library.cancel")}
            </Button>
            <Button type="submit" disabled={!valid}>
              {t("library.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
