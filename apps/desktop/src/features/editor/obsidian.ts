/**
 * Wikilinks and tags stay plain text, so Markdown keeps them as typed, and are only
 * decorated on screen.
 */
import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const wikilink = /\[\[([^[\]\n]+)\]\]/g;
const tag = /(?<![\p{L}\p{N}_/#[])#(?=[\p{N}_/-]*\p{L})[\p{L}\p{N}_/-]+/gu;

/** The note a wikilink names, without its folder, heading, or alias. */
function linkedTitle(target: string): string {
  const path = target.split("|")[0]?.split("#")[0] ?? "";
  return (path.split("/").pop() ?? "").replace(/\.md$/i, "").trim();
}

function decorate(doc: ProseMirrorNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, position) => {
    if (node.type.spec.code) return false;
    if (!node.isTextblock) return true;
    // Blanking inline code and leaves keeps offsets equal to positions.
    let text = "";
    node.forEach((child) => {
      const code = child.marks.some((mark) => mark.type.spec.code);
      text += child.isText && !code ? child.text : "\ufffc".repeat(child.nodeSize);
    });
    const add = (match: RegExpMatchArray, attributes: Record<string, string>) => {
      const from = position + 1 + (match.index ?? 0);
      decorations.push(Decoration.inline(from, from + match[0].length, attributes));
    };
    for (const match of text.matchAll(wikilink)) {
      add(match, {
        class: "wikilink",
        "data-wikilink": linkedTitle(match[1] ?? ""),
      });
    }
    for (const match of text.matchAll(tag)) {
      add(match, { class: "tag", "data-tag": match[0] });
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

export function obsidianSyntax(
  openNote: (title: string) => void,
  searchTag: (tag: string) => void,
) {
  return Extension.create({
    name: "obsidianSyntax",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          props: {
            decorations: (state) => decorate(state.doc),
            handleClick: (_view, _position, event) => {
              if (!(event.target instanceof Element)) return false;
              const name = event.target.closest("[data-tag]")?.getAttribute("data-tag");
              if (name) {
                searchTag(name);
                return true;
              }
              const link = event.target.closest("[data-wikilink]");
              const title = link?.getAttribute("data-wikilink");
              if (!title) return false;
              openNote(title);
              return true;
            },
          },
        }),
      ];
    },
  });
}
