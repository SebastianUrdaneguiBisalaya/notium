import { EditorContent, useEditor } from "@tiptap/react";
import { useRef, useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { Document_Serialize } from "@notium/ipc";
import { editorExtensions } from "../extensions";
import { restoreSyntax, splitFrontmatter } from "../markdown";
import { createSlashStore } from "../slash/store";
import { useAutosave } from "../use-autosave";
import { useNoteHost } from "../use-note-host";
import { FormulaDialog } from "./formula-dialog";
import { NoteTitle } from "./note-title";
import { SelectionMenu } from "./selection-menu";
import { SlashMenu } from "./slash-menu";
import { TableControls } from "./table-controls";
import "katex/dist/katex.min.css";

/** Edits one note. Mount it with the document id as its key. */
export function NoteEditor({ document }: { document: Document_Serialize }) {
  const t = useTranslation();
  const { summary } = document;
  const save = useAutosave(summary.workspaceId, summary.id);
  // The editor owns the text from here on; later saves must not reset it.
  const [{ header, body }] = useState(() => splitFrontmatter(document.markdown));

  const [slash] = useState(createSlashStore);
  const area = useRef<HTMLDivElement>(null);
  const host = useNoteHost(summary.workspaceId);

  const editor = useEditor({
    extensions: editorExtensions(slash, t, summary.workspaceId, host),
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
      <div ref={area} className="relative flex flex-1 flex-col">
        <EditorContent editor={editor} className="flex flex-1 flex-col" />
        <TableControls editor={editor} area={area} />
      </div>
      <SlashMenu editor={editor} store={slash} />
      <SelectionMenu editor={editor} />
      <FormulaDialog editor={editor} store={slash} />
    </article>
  );
}
