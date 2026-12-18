import { Extension } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import { Suggestion } from "@tiptap/suggestion";
import type { SuggestionProps } from "@tiptap/suggestion";
import type { MessageKey } from "@notium/i18n";
import { slashCommands } from "./commands";
import type { SlashStore } from "./store";

const normalize = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function matching(editor: Editor, query: string, t: (key: MessageKey) => string) {
  const inTable = editor.isActive("table");
  const wanted = normalize(query);
  return slashCommands.filter(
    (command) =>
      (inTable || !command.inTable) &&
      normalize(`${t(command.label)} ${command.keywords}`).includes(wanted),
  );
}

/** Opens the command menu when `/` starts a word outside code. */
export function slashMenu(store: SlashStore, t: (key: MessageKey) => string) {
  function show({ editor, query, range, clientRect }: SuggestionProps): void {
    const rect = clientRect?.();
    const commands = matching(editor, query, t);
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
    name: "slashMenu",
    addProseMirrorPlugins() {
      const { editor } = this;
      return [
        Suggestion({
          editor,
          char: "/",
          allow: ({ state, range }) => {
            const { parent } = state.doc.resolve(range.from);
            return !parent.type.spec.code;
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
