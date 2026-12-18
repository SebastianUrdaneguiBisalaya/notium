import { formatHotkey } from "@usehotkeys/core";
import { useBindings } from "@usehotkeys/react";
import { useTranslation } from "@notium/i18n/react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@notium/ui/components/dialog";
import { Kbd, KbdGroup } from "@notium/ui/components/kbd";

interface ShortcutsDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
}

export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  const t = useTranslation();
  const bindings = useBindings({ labeledOnly: true });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("shortcuts.title")}</DialogTitle>
          <DialogDescription className="sr-only">
            {t("shortcuts.title")}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60dvh] overflow-y-auto">
          {bindings.length === 0 && (
            <p className="py-3 text-sm text-muted-foreground">
              {t("shortcuts.noShortcuts")}
            </p>
          )}
          <ul className="divide-y">
            {bindings.map((binding) => (
              <li
                key={binding.id}
                className="flex items-center justify-between gap-4 py-3 text-sm"
              >
                <span>{binding.label}</span>
                <KbdGroup>
                  {binding.combos.map((combo) => (
                    <Kbd key={combo}>{formatHotkey(combo)}</Kbd>
                  ))}
                </KbdGroup>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
