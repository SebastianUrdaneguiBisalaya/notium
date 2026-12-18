/** Helpers that keep Obsidian syntax intact around TipTap's Markdown serializer. */

const frontmatter = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)(?:\r?\n)*/;

/** Separates YAML frontmatter, which the editor cannot represent, from the body. */
export function splitFrontmatter(markdown: string): { header: string; body: string } {
  const header = frontmatter.exec(markdown)?.[0] ?? "";
  return { header, body: markdown.slice(header.length) };
}

const unescape = (text: string): string => text.replace(/\\([\\`*_[\]~])/g, "$1");

/**
 * Undoes the serializer's escaping where it would break wikilinks, footnotes and
 * callouts, or leave HTML entities in ordinary prose.
 */
export function restoreSyntax(markdown: string): string {
  return markdown
    .replace(/\\\[\\\[(.*?)\\\]\\\]/g, (_, target: string) => `[[${unescape(target)}]]`)
    .replace(
      /\\\[(\^[^\]\\\n]+|![\w-]+)\\\]/g,
      (_, label: string) => `[${unescape(label)}]`,
    )
    .replace(/(?<=[^\s>][ \t]*)&gt;/g, ">")
    .replace(/&lt;(?![A-Za-z!/?])/g, "<")
    .replace(/&amp;(?![#\w]+;)/g, "&");
}
