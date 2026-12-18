import { Image } from "@tiptap/extension-image";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { AttachmentImage } from "./components/attachment-image";

/** Images whose stored `notium:` destination is resolved only for display. */
export const attachmentImage = (workspaceId: string) =>
  Image.extend<{ workspaceId: string }>({
    addOptions() {
      return { ...this.parent?.(), workspaceId };
    },
    addNodeView() {
      return ReactNodeViewRenderer(AttachmentImage);
    },
  });
