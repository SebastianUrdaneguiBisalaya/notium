import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BaselineIcon,
  BoldIcon,
  CodeIcon,
  HighlighterIcon,
  ItalicIcon,
  LinkIcon,
  RemoveFormattingIcon,
  StrikethroughIcon,
  SubscriptIcon,
  SuperscriptIcon,
  UnderlineIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import type { MessageKey } from "@notium/i18n";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import { Input } from "@notium/ui/components/input";
import { Separator } from "@notium/ui/components/separator";
import { Toggle } from "@notium/ui/components/toggle";

type Chain = ReturnType<Editor["chain"]>;

interface Action {
  id: string;
  label: MessageKey;
  icon: LucideIcon;
  apply(chain: Chain): Chain;
}

const marks: readonly Action[] = [
  { id: "bold", label: "format.bold", icon: BoldIcon, apply: (c) => c.toggleBold() },
  {
    id: "italic",
    label: "format.italic",
    icon: ItalicIcon,
    apply: (c) => c.toggleItalic(),
  },
  {
    id: "underline",
    label: "format.underline",
    icon: UnderlineIcon,
    apply: (c) => c.toggleUnderline(),
  },
  {
    id: "strike",
    label: "format.strike",
    icon: StrikethroughIcon,
    apply: (c) => c.toggleStrike(),
  },
  { id: "code", label: "format.code", icon: CodeIcon, apply: (c) => c.toggleCode() },
  {
    id: "highlight",
    label: "format.highlight",
    icon: HighlighterIcon,
    apply: (c) => c.toggleHighlight(),
  },
  {
    id: "subscript",
    label: "format.subscript",
    icon: SubscriptIcon,
    apply: (c) => c.unsetSuperscript().toggleSubscript(),
  },
  {
    id: "superscript",
    label: "format.superscript",
    icon: SuperscriptIcon,
    apply: (c) => c.unsetSubscript().toggleSuperscript(),
  },
];

const alignments = [
  { id: "left", label: "format.alignLeft", icon: AlignLeftIcon },
  { id: "center", label: "format.alignCenter", icon: AlignCenterIcon },
  { id: "right", label: "format.alignRight", icon: AlignRightIcon },
  { id: "justify", label: "format.alignJustify", icon: AlignJustifyIcon },
] as const;

const colors = [
  { label: "format.colorRed", value: "#e5484d" },
  { label: "format.colorOrange", value: "#f76b15" },
  { label: "format.colorYellow", value: "#d6a100" },
  { label: "format.colorGreen", value: "#30a46c" },
  { label: "format.colorBlue", value: "#3e8ed0" },
  { label: "format.colorPurple", value: "#8e4ec6" },
  { label: "format.colorPink", value: "#d6409f" },
  { label: "format.colorGray", value: "#8b8d98" },
] as const;

/** Keeps the text selected while a button is pressed. */
const keepSelection = (event: MouseEvent) => event.preventDefault();

function LinkForm({ editor, onDone }: { editor: Editor; onDone(): void }) {
  const t = useTranslation();
  const [href, setHref] = useState(() => String(editor.getAttributes("link").href ?? ""));

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const chain = editor.chain().focus().extendMarkRange("link");
    const url = href.trim();
    if (url) chain.setLink({ href: url }).run();
    else chain.unsetLink().run();
    onDone();
  }

  return (
    <form onSubmit={submit} className="flex gap-1">
      <Input
        aria-label={t("format.linkAddress")}
        placeholder="https://"
        className="w-56"
        value={href}
        onChange={(event) => setHref(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            editor.commands.focus();
            onDone();
          }
        }}
      />
      <Button type="submit" size="sm">
        {t("library.save")}
      </Button>
    </form>
  );
}

/** Text actions shown above the selected text. */
export function SelectionMenu({ editor }: { editor: Editor }) {
  const t = useTranslation();
  const [panel, setPanel] = useState<"color" | "link" | null>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const { $from, $to } = current.state.selection;
      return {
        active: marks.filter(({ id }) => current.isActive(id)).map(({ id }) => id),
        link: current.isActive("link"),
        align: alignments.find(({ id }) => current.isActive({ textAlign: id }))?.id,
        // HTML alignment only survives saving on top-level text blocks.
        alignable:
          $from.depth === 1 &&
          $from.sameParent($to) &&
          ["paragraph", "heading"].includes($from.parent.type.name),
      };
    },
  });
  const run = (apply: (chain: Chain) => Chain) => apply(editor.chain().focus()).run();

  return (
    <BubbleMenu
      editor={editor}
      className="z-40 flex w-max flex-col gap-1 rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
      shouldShow={({ editor: current, from, to }) =>
        from < to &&
        !current.isActive("codeBlock") &&
        current.state.doc.textBetween(from, to).length > 0
      }
      options={{ onHide: () => setPanel(null) }}
    >
      <div className="flex items-center gap-0.5">
        {marks.map((action) => (
          <Toggle
            key={action.id}
            size="sm"
            aria-label={t(action.label)}
            title={t(action.label)}
            pressed={state.active.includes(action.id)}
            onMouseDown={keepSelection}
            onPressedChange={() => run(action.apply)}
          >
            <action.icon />
          </Toggle>
        ))}
      </div>
      <Separator />
      <div className="flex items-center gap-0.5">
        <Toggle
          size="sm"
          aria-label={t("format.color")}
          title={t("format.color")}
          pressed={panel === "color"}
          onMouseDown={keepSelection}
          onPressedChange={(pressed) => setPanel(pressed ? "color" : null)}
        >
          <BaselineIcon />
        </Toggle>
        <Toggle
          size="sm"
          aria-label={t("format.link")}
          title={t("format.link")}
          pressed={state.link || panel === "link"}
          onMouseDown={keepSelection}
          onPressedChange={() => setPanel(panel === "link" ? null : "link")}
        >
          <LinkIcon />
        </Toggle>
        {alignments.map((alignment) => (
          <Toggle
            key={alignment.id}
            size="sm"
            aria-label={t(alignment.label)}
            title={t(alignment.label)}
            disabled={!state.alignable}
            pressed={state.align === alignment.id}
            onMouseDown={keepSelection}
            onPressedChange={() => run((c) => c.setTextAlign(alignment.id))}
          >
            <alignment.icon />
          </Toggle>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("format.clear")}
          title={t("format.clear")}
          onMouseDown={keepSelection}
          onClick={() => run((c) => c.unsetAllMarks().unsetTextAlign())}
        >
          <RemoveFormattingIcon />
        </Button>
      </div>
      {panel === "color" && (
        <div className="flex gap-0.5">
          {colors.map((color) => (
            <Button
              key={color.value}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t(color.label)}
              title={t(color.label)}
              onMouseDown={keepSelection}
              onClick={() => run((c) => c.setColor(color.value))}
            >
              <span
                className="size-4 rounded-full"
                style={{ backgroundColor: color.value }}
              />
            </Button>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onMouseDown={keepSelection}
            onClick={() => run((c) => c.unsetColor())}
          >
            {t("format.defaultColor")}
          </Button>
        </div>
      )}
      {panel === "link" && <LinkForm editor={editor} onDone={() => setPanel(null)} />}
    </BubbleMenu>
  );
}
