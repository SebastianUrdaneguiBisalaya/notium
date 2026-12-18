import { useNavigate } from "@tanstack/react-router";
import type { Editor } from "@tiptap/core";
import type { DocumentSummary_Serialize } from "@notium/ipc";
import {
  attachFileOptions,
  documentsKey,
  documentsQueryOptions,
  useMutation,
  useQueryClient,
} from "@notium/query";
import { libraryTransport } from "../../lib/transport";
import { useCreateDocument } from "../library/use-create-document";
import { useTabs } from "../tabs/store";
import { attachmentPrefix } from "./components/attachment-image";

const imageFile = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;

/** What the editor needs from the app: other notes and file attachments. */
export function useNoteHost(workspaceId: string) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const openDocument = useTabs((state) => state.openDocument);
  const { createDocument } = useCreateDocument();
  const { mutate: attach } = useMutation(attachFileOptions(libraryTransport));

  return {
    titles: (): string[] =>
      client
        .getQueryData<DocumentSummary_Serialize[]>(documentsKey(workspaceId))
        ?.map((document) => document.title) ?? [],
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
          if (!attachment || editor.isDestroyed) return;
          const target = `${attachmentPrefix}${attachment.id}`;
          const name = attachment.fileName;
          const chain = editor.chain().focus();
          if (imageFile.test(name)) {
            chain.setImage({ src: target, alt: name }).run();
          } else {
            chain
              .insertContent({
                type: "text",
                text: name,
                marks: [{ type: "link", attrs: { href: target } }],
              })
              .run();
          }
        },
      });
    },
  };
}

export type NoteHost = ReturnType<typeof useNoteHost>;
