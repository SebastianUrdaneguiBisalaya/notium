import { Extension } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion } from "@tiptap/suggestion";
import type { SuggestionProps } from "@tiptap/suggestion";
import type { MenuItem, SlashStore } from "./store";

interface SuggestionMenuOptions {
  name: string;
  char: string;
  /** Lets the query contain spaces, as note titles do. */
  allowSpaces?: boolean;
  items(editor: Editor, query: string): MenuItem[];
}

/** Lists items for the text typed after `char`, outside code. */
export function suggestionMenu(store: SlashStore, options: SuggestionMenuOptions) {
  function show({ editor, query, range, clientRect }: SuggestionProps): void {
    const rect = clientRect?.();
    // A closing bracket ends the query of a wikilink.
    const commands = query.includes("]") ? [] : options.items(editor, query);
    const first = commands[0];
    store.setState({
      menu:
        rect && first
          ? {
              range,
              rect: {
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height,
              },
              commands,
              selected: first.id,
            }
          : null,
    });
  }

  return Extension.create({
    name: options.name,
    addProseMirrorPlugins() {
      const { editor } = this;
      return [
        Suggestion({
          editor,
          pluginKey: new PluginKey(options.name),
          char: options.char,
          allowSpaces: options.allowSpaces,
          allow: ({ state, range }) => {
            const { parent } = state.doc.resolve(range.from);
            const marks = state.doc.nodeAt(range.from)?.marks ?? [];
            return !parent.type.spec.code && !marks.some((mark) => mark.type.spec.code);
          },
          render: () => ({
            onStart: show,
            onUpdate: show,
            onExit: () => store.setState({ menu: null }),
            onKeyDown: ({ event }) => {
              const { menu } = store.getState();
              if (!menu) return false;
              const index = menu.commands.findIndex(({ id }) => id === menu.selected);
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                const step = event.key === "ArrowDown" ? 1 : -1;
                const next =
                  menu.commands[
                    (index + step + menu.commands.length) % menu.commands.length
                  ];
                if (next) store.setState({ menu: { ...menu, selected: next.id } });
                return true;
              }
              if (event.key === "Enter" || event.key === "Tab") {
                menu.commands[index]?.run(editor, menu.range, store);
                return true;
              }
              return false;
            },
          }),
        }),
      ];
    },
  });
}
