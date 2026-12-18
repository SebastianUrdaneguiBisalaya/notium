import type { Editor, Range } from "@tiptap/core";
import {
  Columns3Icon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  Heading4Icon,
  Heading5Icon,
  Heading6Icon,
  ListIcon,
  ListOrderedIcon,
  ListTodoIcon,
  MinusIcon,
  PilcrowIcon,
  QuoteIcon,
  Rows3Icon,
  SigmaIcon,
  SquareCodeIcon,
  SquareSigmaIcon,
  TableIcon,
  Trash2Icon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { MessageKey } from "@notium/i18n";
import type { FormulaKind, SlashStore } from "./store";

export interface SlashCommand {
  id: string;
  label: MessageKey;
  /** Extra words that match the query, besides the translated label. */
  keywords: string;
  icon: LucideIcon;
  /** Table commands only appear inside a table. */
  inTable?: boolean;
  run(editor: Editor, range: Range, store: SlashStore): void;
}

type Chain = ReturnType<Editor["chain"]>;

/** Removes the typed `/query` and applies a change in one undo step. */
function apply(change: (chain: Chain) => Chain): SlashCommand["run"] {
  return (editor, range) => {
    change(editor.chain().focus().deleteRange(range)).run();
  };
}

function formula(kind: FormulaKind): SlashCommand["run"] {
  return (editor, range, store) => {
    editor.chain().focus().deleteRange(range).run();
    store.setState({ formula: { kind, latex: "" } });
  };
}

const headingIcons = [
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  Heading4Icon,
  Heading5Icon,
  Heading6Icon,
] as const;

const headings: SlashCommand[] = ([1, 2, 3, 4, 5, 6] as const).map((level) => ({
  id: `heading${level}`,
  label: `slash.heading${level}`,
  keywords: `heading title h${level}`,
  icon: headingIcons[level - 1] ?? Heading1Icon,
  run: apply((chain) => chain.setHeading({ level })),
}));

export const slashCommands: readonly SlashCommand[] = [
  {
    id: "paragraph",
    label: "slash.paragraph",
    keywords: "text paragraph",
    icon: PilcrowIcon,
    run: apply((chain) => chain.setParagraph()),
  },
  ...headings,
  {
    id: "bulletList",
    label: "slash.bulletList",
    keywords: "bullet list ul",
    icon: ListIcon,
    run: apply((chain) => chain.toggleBulletList()),
  },
  {
    id: "orderedList",
    label: "slash.orderedList",
    keywords: "numbered ordered list ol",
    icon: ListOrderedIcon,
    run: apply((chain) => chain.toggleOrderedList()),
  },
  {
    id: "taskList",
    label: "slash.taskList",
    keywords: "task todo checkbox list",
    icon: ListTodoIcon,
    run: apply((chain) => chain.toggleTaskList()),
  },
  {
    id: "quote",
    label: "slash.quote",
    keywords: "quote blockquote",
    icon: QuoteIcon,
    run: apply((chain) => chain.toggleBlockquote()),
  },
  {
    id: "codeBlock",
    label: "slash.codeBlock",
    keywords: "code block",
    icon: SquareCodeIcon,
    run: apply((chain) => chain.toggleCodeBlock()),
  },
  {
    id: "divider",
    label: "slash.divider",
    keywords: "divider separator horizontal rule hr",
    icon: MinusIcon,
    run: apply((chain) => chain.setHorizontalRule()),
  },
  {
    id: "table",
    label: "slash.table",
    keywords: "table grid",
    icon: TableIcon,
    run: apply((chain) => chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true })),
  },
  {
    id: "addRow",
    label: "slash.addRow",
    keywords: "table row",
    icon: Rows3Icon,
    inTable: true,
    run: apply((chain) => chain.addRowAfter()),
  },
  {
    id: "addColumn",
    label: "slash.addColumn",
    keywords: "table column",
    icon: Columns3Icon,
    inTable: true,
    run: apply((chain) => chain.addColumnAfter()),
  },
  {
    id: "deleteRow",
    label: "slash.deleteRow",
    keywords: "table row remove",
    icon: Trash2Icon,
    inTable: true,
    run: apply((chain) => chain.deleteRow()),
  },
  {
    id: "deleteColumn",
    label: "slash.deleteColumn",
    keywords: "table column remove",
    icon: Trash2Icon,
    inTable: true,
    run: apply((chain) => chain.deleteColumn()),
  },
  {
    id: "deleteTable",
    label: "slash.deleteTable",
    keywords: "table remove",
    icon: Trash2Icon,
    inTable: true,
    run: apply((chain) => chain.deleteTable()),
  },
  {
    id: "inlineMath",
    label: "slash.inlineMath",
    keywords: "math formula latex inline",
    icon: SigmaIcon,
    run: formula("inline"),
  },
  {
    id: "blockMath",
    label: "slash.blockMath",
    keywords: "math formula latex block equation",
    icon: SquareSigmaIcon,
    run: formula("block"),
  },
];
