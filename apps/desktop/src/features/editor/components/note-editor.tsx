import { EditorContent, useEditor } from "@tiptap/react";
import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { Document_Serialize } from "@notium/ipc";
import { editorExtensions } from "../extensions";
import { restoreSyntax, splitFrontmatter } from "../markdown";
import { useAutosave } from "../use-autosave";
import { NoteTitle } from "./note-title";
import "katex/dist/katex.min.css";

/** Edits one note. Mount it with the document id as its key. */
export function NoteEditor({ document }: { document: Document_Serialize }) {
  const t = useTranslation();
  const { summary } = document;
  const save = useAutosave(summary.workspaceId, summary.id);
  // The editor owns the text from here on; later saves must not reset it.
  const [{ header, body }] = useState(() => splitFrontmatter(document.markdown));

  const editor = useEditor({
    extensions: editorExtensions(t("editor.placeholder")),
    content: body,
    contentType: "markdown",
    editorProps: {
      attributes: { "aria-label": t("editor.content"), class: "note-content" },
    },
    // Only edits are saved, so opening a note never rewrites it.
    onUpdate: ({ editor: current }) =>
      save(header + restoreSyntax(current.getMarkdown())),
  });

  return (
    <article className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-8 py-10">
      <NoteTitle summary={summary} />
      <EditorContent editor={editor} className="flex flex-1 flex-col" />
    </article>
  );
}
