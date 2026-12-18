import type { Editor } from "@tiptap/core";
import { FileTextIcon, PaperclipIcon } from "lucide-react";
import type { MessageKey } from "@notium/i18n";
import { slashCommands } from "./commands";
import { suggestionMenu } from "./extension";
import type { MenuItem, SlashStore } from "./store";

const normalize = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** `/` lists the block commands, plus attaching a file. */
export function slashMenu(
  store: SlashStore,
  t: (key: MessageKey) => string,
  attachFile: (editor: Editor) => void,
) {
  const attach = {
    id: "attach",
    label: "slash.attach" as const,
    keywords: "attach file image embed",
    icon: PaperclipIcon,
    inTable: false,
    run: (editor: Editor, range: { from: number; to: number }) => {
      editor.chain().focus().deleteRange(range).run();
      attachFile(editor);
    },
  };
  return suggestionMenu(store, {
    name: "slashMenu",
    char: "/",
    items(editor, query) {
      const inTable = editor.isActive("table");
      const wanted = normalize(query);
      return [...slashCommands, attach]
        .filter(
          (command) =>
            (inTable || !command.inTable) &&
            normalize(`${t(command.label)} ${command.keywords}`).includes(wanted),
        )
        .map(({ id, label, icon, run }): MenuItem => ({
          id,
          label: t(label),
          icon,
          run,
        }));
    },
  });
}

/** `[[` lists the notes of the workspace and inserts a wikilink. */
export function wikilinkMenu(store: SlashStore, titles: () => string[]) {
  return suggestionMenu(store, {
    name: "wikilinkMenu",
    char: "[[",
    allowSpaces: true,
    items(_, query) {
      const wanted = normalize(query);
      return titles()
        .filter((title) => normalize(title).includes(wanted))
        .slice(0, 20)
        .map((title): MenuItem => ({
          id: title,
          label: title,
          icon: FileTextIcon,
          run(editor, range) {
            // Inserted as text, so brackets are not read as Markdown.
            editor
              .chain()
              .focus()
              .insertContentAt(range, { type: "text", text: `[[${title}]]` })
              .run();
          },
        }));
    },
  });
}
