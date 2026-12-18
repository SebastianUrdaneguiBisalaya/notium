import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "@notium/i18n/react";
import {
  createCanvasOptions,
  createDocumentOptions,
  useMutation,
  useQueryClient,
} from "@notium/query";
import { libraryTransport } from "../../lib/transport";
import { useTabs } from "../tabs/store";

/** Creates a document, with a default title, and opens it in a tab. */
export function useCreateDocument() {
  const t = useTranslation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const openDocument = useTabs((state) => state.openDocument);
  const create = useMutation(createDocumentOptions(libraryTransport, client));

  return {
    isPending: create.isPending,
    createDocument(
      workspaceId: string,
      title = t("library.untitledDocument"),
      folderId: string | null = null,
    ): void {
      create.mutate(
        { workspaceId, title, folderId },
        {
          onSuccess: (document) => {
            const documentId = document.summary.id;
            openDocument({ documentId, workspaceId });
            void navigate({ to: "/documents/$documentId", params: { documentId } });
          },
        },
      );
    },
  };
}

/** Creates a canvas, with a default title, and opens it in a tab. */
export function useCreateCanvas() {
  const t = useTranslation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const openDocument = useTabs((state) => state.openDocument);
  const create = useMutation(createCanvasOptions(libraryTransport, client));

  return {
    isPending: create.isPending,
    createCanvas(workspaceId: string, folderId: string | null = null): void {
      create.mutate(
        { workspaceId, title: t("canvas.untitled"), folderId },
        {
          onSuccess: ({ summary }) => {
            const documentId = summary.id;
            openDocument({ kind: "canvas", documentId, workspaceId });
            void navigate({
              to: "/canvases/$canvasId",
              params: { canvasId: documentId },
            });
          },
        },
      );
    },
  };
}
