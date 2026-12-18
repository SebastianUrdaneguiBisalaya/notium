import { useNavigate } from "@tanstack/react-router";
import type { Editor } from "@tiptap/core";
import type { Attachment_Serialize, DocumentSummary_Serialize } from "@notium/ipc";
import {
  attachContentOptions,
  attachFileOptions,
  documentsKey,
  documentsQueryOptions,
  useMutation,
  useQueryClient,
} from "@notium/query";
import { libraryTransport } from "../../lib/transport";
import { useLibraryUi } from "../../stores/library-ui";
import { useCreateDocument } from "../library/use-create-document";
import { useTabs } from "../tabs/store";
import { attachmentPrefix } from "./components/attachment-image";

const imageFile = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;

/** Embeds an image, or links any other file. */
function insertAttachment(
  editor: Editor,
  attachment: Attachment_Serialize,
  position?: number,
): void {
  if (editor.isDestroyed) return;
  const target = `${attachmentPrefix}${attachment.id}`;
  const name = attachment.fileName;
  const content = imageFile.test(name)
    ? { type: "image", attrs: { src: target, alt: name } }
    : { type: "text", text: name, marks: [{ type: "link", attrs: { href: target } }] };
  // The document can have changed while the file was being stored.
  const at = Math.min(
    position ?? editor.state.selection.to,
    editor.state.doc.content.size,
  );
  editor.chain().focus().insertContentAt(at, content).run();
}

/** What the editor needs from the app: other notes and file attachments. */
export function useNoteHost(workspaceId: string) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const openDocument = useTabs((state) => state.openDocument);
  const { createDocument } = useCreateDocument();
  const { mutate: attach } = useMutation(attachFileOptions(libraryTransport));
  const { mutateAsync: attachContent } = useMutation(
    attachContentOptions(libraryTransport),
  );

  return {
    titles: (): string[] =>
      client
        .getQueryData<DocumentSummary_Serialize[]>(documentsKey(workspaceId))
        ?.map((document) => document.title) ?? [],
    searchTag(tag: string): void {
      const ui = useLibraryUi.getState();
      ui.setSearchQuery(tag);
      ui.setSearchOpen(true);
    },
    /** Opens the linked note, creating it first if it does not exist yet. */
    openNote(title: string): void {
      void client
        .ensureQueryData(documentsQueryOptions(libraryTransport, workspaceId))
        .then((documents) => {
          const found = documents.find(
            (document) => document.title.toLowerCase() === title.toLowerCase(),
          );
          if (!found) return createDocument(workspaceId, title);
          openDocument({ documentId: found.id, workspaceId });
          return navigate({
            to: "/documents/$documentId",
            params: { documentId: found.id },
          });
        });
    },
    attachFile(editor: Editor): void {
      attach(workspaceId, {
        onSuccess: (attachment) => {
          if (attachment) insertAttachment(editor, attachment);
        },
      });
    },
    /** Stores dropped or pasted files and embeds them, in order, at `position`. */
    attachContent(editor: Editor, files: File[], position?: number): void {
      // One at a time, so the files appear in the order they were given.
      void files
        .reduce(
          (previous, file) =>
            previous.then(async (next) => {
              const attachment = await attachContent({ workspaceId, file });
              insertAttachment(editor, attachment, next);
              // Following files go after this one instead of replacing it.
              return editor.isDestroyed ? next : editor.state.selection.to;
            }),
          Promise.resolve(position),
        )
        .catch(() => {
          // The query client already reported the failure.
        });
    },
  };
}

export type NoteHost = ReturnType<typeof useNoteHost>;
