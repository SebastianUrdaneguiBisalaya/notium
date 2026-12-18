import { useCallback, useEffect, useRef } from "react";
import type { Document_Serialize } from "@notium/ipc";
import {
  documentKey,
  saveDocumentOptions,
  useMutation,
  useQueryClient,
} from "@notium/query";
import { libraryTransport } from "../../lib/transport";

const delay = 500;

/** Saves the latest Markdown after a pause in typing, or as soon as the note closes. */
export function useAutosave(workspaceId: string, documentId: string) {
  const client = useQueryClient();
  const { mutate } = useMutation(saveDocumentOptions(libraryTransport, client));
  const draft = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const markdown = draft.current;
    if (markdown === null) return;
    draft.current = null;
    // Cached at once, so reopening the note before the save ends shows this text.
    client.setQueryData<Document_Serialize>(
      documentKey(documentId),
      (current) => current && { ...current, markdown },
    );
    mutate({ workspaceId, documentId, markdown });
  }, [client, mutate, workspaceId, documentId]);

  useEffect(() => {
    window.addEventListener("blur", flush);
    return () => {
      window.removeEventListener("blur", flush);
      flush();
    };
  }, [flush]);

  return useCallback(
    (markdown: string) => {
      draft.current = markdown;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, delay);
    },
    [flush],
  );
}
