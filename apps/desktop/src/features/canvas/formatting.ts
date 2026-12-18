export const markers = { bold: "**", italic: "*" } as const;

export type Format = keyof typeof markers;

interface Formatted {
  text: string;
  start: number;
  end: number;
}

/** Adds the Markdown markers of a format around a range, or takes them away. */
export function toggleFormat(
  text: string,
  start: number,
  end: number,
  format: Format,
): Formatted {
  // With nothing selected the whole text changes.
  let from = start === end ? 0 : start;
  let to = start === end ? text.length : end;
  while (from < to && /[\s*]/.test(text.charAt(from))) from += 1;
  while (to > from && /[\s*]/.test(text.charAt(to - 1))) to -= 1;
  const stars = Math.min(
    /\**$/.exec(text.slice(0, from))?.[0].length ?? 0,
    /^\**/.exec(text.slice(to))?.[0].length ?? 0,
  );
  // Two stars are bold, one is italic, and three are both.
  const applied = format === "bold" ? stars >= 2 : stars % 2 === 1;
  const marker = markers[format];
  const size = marker.length;
  const inside = text.slice(from, to);
  return applied
    ? {
        text: text.slice(0, from - size) + inside + text.slice(to + size),
        start: from - size,
        end: to - size,
      }
    : {
        text: text.slice(0, from) + marker + inside + marker + text.slice(to),
        start: from + size,
        end: to + size,
      };
}
