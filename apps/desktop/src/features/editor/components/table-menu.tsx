import type { Editor } from "@tiptap/core";
import { BubbleMenu } from "@tiptap/react/menus";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";

type Chain = ReturnType<Editor["chain"]>;

const actions = [
  { label: "slash.addRow", apply: (chain: Chain) => chain.addRowAfter() },
  { label: "slash.addColumn", apply: (chain: Chain) => chain.addColumnAfter() },
  { label: "slash.deleteRow", apply: (chain: Chain) => chain.deleteRow() },
  { label: "slash.deleteColumn", apply: (chain: Chain) => chain.deleteColumn() },
  { label: "slash.deleteTable", apply: (chain: Chain) => chain.deleteTable() },
] as const;

/** Rows and columns actions, shown while the cursor is in a table. */
export function TableMenu({ editor }: { editor: Editor }) {
  const t = useTranslation();
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="tableMenu"
      className="z-40 flex w-max max-w-md flex-wrap gap-0.5 rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
      // A text selection has its own menu.
      shouldShow={({ editor: current, from, to }) =>
        from === to && current.isFocused && current.isActive("table")
      }
    >
      {actions.map((action) => (
        <Button
          key={action.label}
          type="button"
          variant="ghost"
          size="sm"
          // Keeps the cursor in its cell while the button is pressed.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => action.apply(editor.chain().focus()).run()}
        >
          {t(action.label)}
        </Button>
      ))}
    </BubbleMenu>
  );
}
