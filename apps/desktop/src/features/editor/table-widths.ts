/**
 * Markdown tables cannot express column widths, so they are kept in an Obsidian
 * comment above the table, which reading views hide: `%% notium:widths 240,0 %%`.
 * A zero leaves that column to size itself.
 */
import { Extension } from "@tiptap/core";
import type { JSONContent } from "@tiptap/core";
import { Table } from "@tiptap/extension-table";

const marker = "%% notium:widths ";
const comment = /^%% notium:widths (\d+(?:,\d+)*) %%[ \t]*\n+/;

function columnWidths(table: JSONContent): number[] {
  return (table.content?.[0]?.content ?? []).flatMap((cell) => {
    const widths: unknown = cell.attrs?.colwidth;
    const span: unknown = cell.attrs?.colspan;
    return Array.from({ length: typeof span === "number" ? span : 1 }, (_, index) => {
      const width: unknown = Array.isArray(widths) ? widths[index] : 0;
      return typeof width === "number" ? Math.round(width) : 0;
    });
  });
}

function withWidths(table: JSONContent, widths: number[]): JSONContent {
  return {
    ...table,
    content: table.content?.map((row) => ({
      ...row,
      content: row.content?.map((cell, column) => {
        const width = widths[column];
        return width ? { ...cell, attrs: { ...cell.attrs, colwidth: [width] } } : cell;
      }),
    })),
  };
}

/** Writes a table's widths above it. */
export const sizedTable = Table.extend({
  renderMarkdown(node, helpers, context) {
    const table = this.parent?.(node, helpers, context) ?? "";
    const widths = columnWidths(node);
    if (!widths.some(Boolean)) return table;
    return `\n${marker}${widths.join(",")} %%${table}`;
  },
});

/** Reads the comment back together with the table under it. */
export const tableWidthsComment = Extension.create({
  name: "tableWidthsComment",
  markdownTokenName: "tableWithWidths",
  markdownTokenizer: {
    name: "tableWithWidths",
    level: "block",
    start: (source) => source.indexOf(marker),
    tokenize(source, _tokens, lexer) {
      const match = comment.exec(source);
      if (!match) return undefined;
      // A table ends at a blank line, so nothing past it needs reading.
      const rest = source.slice(match[0].length);
      const end = rest.indexOf("\n\n");
      const table = lexer.blockTokens(end < 0 ? rest : rest.slice(0, end))[0];
      if (table?.type !== "table" || !table.raw) return undefined;
      return {
        type: "tableWithWidths",
        raw: match[0] + table.raw,
        tokens: [table],
      };
    },
  },
  parseMarkdown: (token, helpers) => {
    const widths =
      comment
        .exec(token.raw ?? "")?.[1]
        ?.split(",")
        .map(Number) ?? [];
    const parsed = helpers.parseBlockChildren?.(token.tokens ?? []) ?? [];
    return parsed.map((table) => withWidths(table, widths));
  },
});
