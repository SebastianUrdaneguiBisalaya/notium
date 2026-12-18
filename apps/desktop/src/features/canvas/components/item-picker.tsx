import { useTranslation } from "@notium/i18n/react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@notium/ui/components/command";

interface ItemPickerProps {
  title: string;
  items: { id: string; title: string }[];
  onPick(id: string): void;
  onClose(): void;
}

/** Searches the notes or canvases that can be put on the board. */
export function ItemPicker({ title, items, onPick, onClose }: ItemPickerProps) {
  const t = useTranslation();
  return (
    <CommandDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      description={title}
    >
      <Command>
        <CommandInput placeholder={title} />
        <CommandList>
          <CommandEmpty>{t("canvas.nothingFound")}</CommandEmpty>
          {items.map((item) => (
            <CommandItem
              key={item.id}
              value={`${item.title} ${item.id}`}
              onSelect={() => {
                onPick(item.id);
                onClose();
              }}
            >
              <span className="truncate">{item.title}</span>
            </CommandItem>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
