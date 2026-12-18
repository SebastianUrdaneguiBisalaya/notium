import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Highlight } from "@tiptap/extension-highlight";
import { Image } from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Mathematics } from "@tiptap/extension-mathematics";
import { TableKit } from "@tiptap/extension-table";
import { Typography } from "@tiptap/extension-typography";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import { StarterKit } from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";

const lowlight = createLowlight(common);

/** Every extension here has a Markdown form, so saving never drops content. */
export function editorExtensions(placeholder: string) {
  return [
    // Underline has no Markdown syntax that other apps understand.
    StarterKit.configure({
      codeBlock: false,
      underline: false,
      link: { openOnClick: false },
    }),
    CodeBlockLowlight.configure({ lowlight }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit,
    Image,
    Highlight,
    Typography,
    Mathematics,
    Placeholder.configure({ placeholder }),
    Markdown,
  ];
}
