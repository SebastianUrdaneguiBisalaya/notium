import { useCallback, useEffect, useRef } from "react";
import type { CanvasContent_Deserialize } from "@notium/ipc";
import { saveCanvasOptions, useMutation, useQueryClient } from "@notium/query";
import { libraryTransport } from "../../lib/transport";

const delay = 500;

/** Saves the latest content after a pause in changes, or as soon as the canvas closes. */
export function useCanvasAutosave(
  workspaceId: string,
  canvasId: string,
  content: CanvasContent_Deserialize,
): void {
  const client = useQueryClient();
  const { mutate } = useMutation(saveCanvasOptions(libraryTransport, client));
  const serialized = JSON.stringify(content);
  const saved = useRef(serialized);
  const draft = useRef<CanvasContent_Deserialize | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    if (!draft.current) return;
    mutate({ workspaceId, canvasId, content: draft.current });
    draft.current = null;
  }, [mutate, workspaceId, canvasId]);

  // Selecting and measuring also change the nodes, so only real changes are saved.
  useEffect(() => {
    if (serialized === saved.current) return;
    saved.current = serialized;
    draft.current = content;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, delay);
  }, [serialized, content, flush]);

  useEffect(() => {
    window.addEventListener("blur", flush);
    return () => {
      window.removeEventListener("blur", flush);
      flush();
    };
  }, [flush]);
}
