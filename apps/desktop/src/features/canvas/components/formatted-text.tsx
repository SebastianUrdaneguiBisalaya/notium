import { Lexer } from "marked";
import type { Token } from "marked";
import type { ReactNode } from "react";

function render(tokens: Token[]): ReactNode[] {
  return tokens.map((token, index) => {
    const inner = "tokens" in token && token.tokens ? render(token.tokens) : null;
    // The tokens of one text never reorder.
    // oxlint-disable-next-line react/no-array-index-key
    if (token.type === "strong") return <strong key={index}>{inner}</strong>;
    // oxlint-disable-next-line react/no-array-index-key
    if (token.type === "em") return <em key={index}>{inner}</em>;
    // Anything else shows as written.
    return token.type === "escape" ? token.text : token.raw;
  });
}

/** Plain text with the bold and italic of Markdown applied. */
export function FormattedText({ text }: { text: string }) {
  return render(Lexer.lexInline(text));
}
