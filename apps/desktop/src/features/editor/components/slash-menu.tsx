import type { Editor } from "@tiptap/core";
import { useStore } from "zustand";
import { useTranslation } from "@notium/i18n/react";
import { Command, CommandItem, CommandList } from "@notium/ui/components/command";
import { Popover, PopoverContent, PopoverTrigger } from "@notium/ui/components/popover";
import type { SlashStore } from "../slash/store";

/** The command list does not follow a selection changed from the editor's keyboard. */
const reveal = (item: HTMLDivElement | null) =>
  item?.scrollIntoView({ block: "nearest" });

export function SlashMenu({ editor, store }: { editor: Editor; store: SlashStore }) {
  const t = useTranslation();
  const menu = useStore(store, (state) => state.menu);
  if (!menu) return null;

  return (
    <Popover open onOpenChange={(open) => !open && store.setState({ menu: null })}>
      {/* An invisible anchor over the typed slash. */}
      <PopoverTrigger
        nativeButton={false}
        render={
          <span
            aria-hidden
            tabIndex={-1}
            className="pointer-events-none fixed"
            style={menu.rect}
          />
        }
      />
      <PopoverContent
        align="start"
        className="w-64 p-0"
        // Typing continues in the editor while the menu is open.
        initialFocus={false}
        finalFocus={false}
        onMouseDown={(event) => event.preventDefault()}
      >
        <Command
          shouldFilter={false}
          value={menu.selected}
          onValueChange={(selected) => store.setState({ menu: { ...menu, selected } })}
        >
          <CommandList>
            {menu.commands.map((command) => (
              <CommandItem
                key={command.id}
                value={command.id}
                ref={command.id === menu.selected ? reveal : undefined}
                onSelect={() => command.run(editor, menu.range, store)}
              >
                <command.icon />
                {t(command.label)}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
