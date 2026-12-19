import {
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
  PaperclipIcon,
  PilcrowIcon,
  QuoteIcon,
  SigmaIcon,
  SquareCodeIcon,
  SquareSigmaIcon,
  TableIcon,
} from "lucide-react";
import { useTranslation } from "@notium/i18n/react";
import { Command, CommandItem, CommandList } from "@notium/ui/components/command";
import { MockupFrame } from "../../../components/mockup-frame";
import { useQuietSelection } from "../../../lib/use-quiet-selection";

/** The commands of the app's slash menu outside a table, in its order. */
const commands = [
  { id: "paragraph", Icon: PilcrowIcon },
  { id: "heading1", Icon: Heading1Icon },
  { id: "heading2", Icon: Heading2Icon },
  { id: "heading3", Icon: Heading3Icon },
  { id: "heading4", Icon: Heading4Icon },
  { id: "heading5", Icon: Heading5Icon },
  { id: "heading6", Icon: Heading6Icon },
  { id: "bulletList", Icon: ListIcon },
  { id: "orderedList", Icon: ListOrderedIcon },
  { id: "taskList", Icon: ListTodoIcon },
  { id: "quote", Icon: QuoteIcon },
  { id: "codeBlock", Icon: SquareCodeIcon },
  { id: "divider", Icon: MinusIcon },
  { id: "table", Icon: TableIcon },
  { id: "inlineMath", Icon: SigmaIcon },
  { id: "blockMath", Icon: SquareSigmaIcon },
  { id: "attach", Icon: PaperclipIcon },
] as const;

export function SlashMenuMockup() {
  const t = useTranslation();
  const { untouched, props } = useQuietSelection();
  return (
    <MockupFrame className="h-80 p-4">
      <p aria-hidden>/</p>
      <div className="mt-1 w-64 max-w-full overflow-hidden rounded-lg bg-popover shadow-md ring-1 ring-foreground/10">
        <Command {...props} shouldFilter={false} label={t("editor.content")}>
          <CommandList className="max-h-52">
            {commands.map(({ id, Icon }, index) => (
              <CommandItem
                key={id}
                value={id}
                className={untouched && index === 0 ? "bg-muted" : undefined}
              >
                <Icon />
                {t(`slash.${id}`)}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </div>
    </MockupFrame>
  );
}
