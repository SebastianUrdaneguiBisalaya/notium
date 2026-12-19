import { generateHTML } from "@tiptap/core";
import type { Extensions } from "@tiptap/core";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { FileHandler } from "@tiptap/extension-file-handler";
import { Highlight } from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Mathematics } from "@tiptap/extension-mathematics";
import { TableKit } from "@tiptap/extension-table";
import { Typography } from "@tiptap/extension-typography";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import { StarterKit } from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import type { MessageKey } from "@notium/i18n";
import { attachmentImage } from "./attachment-extension";
import { formattingExtensions } from "./formatting";
import { obsidianSyntax } from "./obsidian";
import { slashMenu, wikilinkMenu } from "./slash/menus";
import type { SlashStore } from "./slash/store";
import { sizedTable, tableWidthsComment } from "./table-widths";
import type { NoteHost } from "./use-note-host";

const lowlight = createLowlight(common);

/** Every extension here has a Markdown form, so saving never drops content. */
export function editorExtensions(
  store: SlashStore,
  t: (key: MessageKey) => string,
  workspaceId: string,
  host: NoteHost,
) {
  const extensions: Extensions = [
    // These are replaced by the ones that can be written as HTML.
    StarterKit.configure({
      codeBlock: false,
      heading: false,
      paragraph: false,
      underline: false,
      // Attachment links use their own scheme.
      link: { openOnClick: false, protocols: ["notium"] },
    }),
    CodeBlockLowlight.configure({ lowlight }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: false }),
    // Columns are resized by dragging their borders.
    sizedTable.configure({ resizable: true }),
    tableWidthsComment,
    attachmentImage(workspaceId),
    FileHandler.configure({
      onPaste: (editor, files) => host.attachContent(editor, files),
      onDrop: (editor, files, position) => host.attachContent(editor, files, position),
    }),
    obsidianSyntax(host.openNote, host.searchTag),
    wikilinkMenu(store, host.titles),
    Highlight,
    Typography,
    Mathematics.configure({
      inlineOptions: {
        onClick: (node, pos) =>
          store.setState({
            formula: { kind: "inline", latex: String(node.attrs.latex), pos },
          }),
      },
      blockOptions: {
        onClick: (node, pos) =>
          store.setState({
            formula: { kind: "block", latex: String(node.attrs.latex), pos },
          }),
      },
    }),
    Placeholder.configure({ placeholder: t("editor.placeholder") }),
    slashMenu(store, t, host.attachFile),
    Markdown,
  ];
  extensions.push(
    ...formattingExtensions((node) =>
      generateHTML({ type: "doc", content: [node] }, extensions),
    ),
  );
  return extensions;
}
