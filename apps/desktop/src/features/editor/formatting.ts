/** Formatting that Markdown cannot express, stored as inline HTML inside it. */
import { Mark, mergeAttributes } from "@tiptap/core";
import type { Extensions, JSONContent } from "@tiptap/core";
import { Heading } from "@tiptap/extension-heading";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import { TextAlign } from "@tiptap/extension-text-align";
import { Color, TextStyle } from "@tiptap/extension-text-style";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    htmlUnderline: { toggleUnderline: () => ReturnType };
  }
}

// Written from scratch because TipTap's underline reads and writes `++text++`.
const Underline = Mark.create({
  name: "underline",
  parseHTML: () => [{ tag: "u" }],
  renderHTML: ({ HTMLAttributes }) => ["u", mergeAttributes(HTMLAttributes), 0],
  renderMarkdown: (node, helpers) => `<u>${helpers.renderChildren(node)}</u>`,
  addCommands() {
    return {
      toggleUnderline:
        () =>
        ({ commands }) =>
          commands.toggleMark(this.name),
    };
  },
  addKeyboardShortcuts() {
    return { "Mod-u": () => this.editor.commands.toggleUnderline() };
  },
});

const HtmlSubscript = Subscript.extend({
  renderMarkdown: (node, helpers) => `<sub>${helpers.renderChildren(node)}</sub>`,
});

const HtmlSuperscript = Superscript.extend({
  renderMarkdown: (node, helpers) => `<sup>${helpers.renderChildren(node)}</sup>`,
});

const HtmlTextStyle = TextStyle.extend({
  renderMarkdown: (node, helpers) => {
    const content = helpers.renderChildren(node);
    const color: unknown = node.attrs?.color;
    return typeof color === "string" && color
      ? `<span style="color: ${color}">${content}</span>`
      : content;
  },
});

const isAligned = (node: JSONContent): boolean => {
  const align: unknown = node.attrs?.textAlign;
  return typeof align === "string" && align !== "left";
};

/**
 * Aligned blocks are written entirely as HTML, since Markdown inside an HTML block
 * is not parsed again. Other blocks keep their plain Markdown.
 */
export function formattingExtensions(toHtml: (node: JSONContent) => string): Extensions {
  return [
    Paragraph.extend({
      renderMarkdown(node, helpers, context) {
        if (isAligned(node)) return toHtml(node);
        return this.parent?.(node, helpers, context) ?? "";
      },
    }),
    Heading.extend({
      renderMarkdown(node, helpers, context) {
        if (isAligned(node)) return toHtml(node);
        return this.parent?.(node, helpers, context) ?? "";
      },
    }),
    Underline,
    HtmlSubscript,
    HtmlSuperscript,
    HtmlTextStyle,
    Color,
    TextAlign.configure({ types: ["heading", "paragraph"] }),
  ];
}
