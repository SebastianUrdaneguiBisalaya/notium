import { NodeViewWrapper } from "@tiptap/react";
import type { ReactNodeViewProps } from "@tiptap/react";
import { fileUrl } from "@notium/ipc/platform";
import { attachmentQueryOptions, useQuery } from "@notium/query";
import { libraryTransport } from "../../../lib/transport";

export const attachmentPrefix = "notium:attachment/";

/** Shows an image, loading stored attachments from disk. */
export function AttachmentImage({ node, extension }: ReactNodeViewProps) {
  const source = String(node.attrs.src ?? "");
  const id = source.startsWith(attachmentPrefix)
    ? source.slice(attachmentPrefix.length)
    : null;
  const workspaceId = String(extension.options.workspaceId);
  const file = useQuery({
    ...attachmentQueryOptions(libraryTransport, workspaceId, id ?? ""),
    enabled: id !== null,
  });
  const url = id === null ? source : file.data && fileUrl(file.data.path);

  return (
    <NodeViewWrapper>
      <img src={url} alt={String(node.attrs.alt ?? "")} />
    </NodeViewWrapper>
  );
}
