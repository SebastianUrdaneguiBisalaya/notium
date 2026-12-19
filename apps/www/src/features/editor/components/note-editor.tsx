import { Extension, Mark, mergeAttributes } from "@tiptap/core";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Highlight } from "@tiptap/extension-highlight";
import { Image } from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Mathematics } from "@tiptap/extension-mathematics";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import { TableKit } from "@tiptap/extension-table";
import { Typography } from "@tiptap/extension-typography";
import { Markdown } from "@tiptap/markdown";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { useTranslation } from "@notium/i18n/react";
import "katex/dist/katex.min.css";
import "../note-content.css";

const lowlight = createLowlight(common);

const Underline = Mark.create({
  name: "underline",
  parseHTML: () => [{ tag: "u" }],
  renderHTML: ({ HTMLAttributes }) => ["u", mergeAttributes(HTMLAttributes), 0],
});

/** Wikilinks stay plain text and are only decorated on screen, as in the app. */
const Wikilinks = Extension.create({
  name: "wikilinks",
  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        decorations(state) {
          const found: Decoration[] = [];
          state.doc.descendants((node, position) => {
            if (!node.isText || !node.text) return;
            for (const match of node.text.matchAll(/\[\[[^[\]\n]+\]\]/g)) {
              const from = position + match.index;
              found.push(
                Decoration.inline(from, from + match[0].length, { class: "wikilink" }),
              );
            }
          });
          return DecorationSet.create(state.doc, found);
        },
      },
    }),
  ],
});

const extensions = [
  StarterKit.configure({
    codeBlock: false,
    underline: false,
    link: { openOnClick: false },
  }),
  CodeBlockLowlight.configure({ lowlight }),
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit,
  Image.configure({ HTMLAttributes: { loading: "lazy", decoding: "async" } }),
  Underline,
  Subscript,
  Superscript,
  Highlight,
  Typography,
  Mathematics,
  Wikilinks,
  Markdown,
];

/** The app's note editor, with nothing saved. */
export function NoteEditor({ markdown }: { markdown: string }) {
  const t = useTranslation();
  const editor = useEditor({
    extensions,
    content: markdown,
    contentType: "markdown",
    immediatelyRender: false,
    editorProps: {
      attributes: { "aria-label": t("editor.content"), class: "note-content" },
    },
  });
  return <EditorContent editor={editor} className="flex flex-1 flex-col" />;
}
