import { cn } from "cn";
import { useCallback } from "react";
import type { KeyboardEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Textarea } from "@notium/ui/components/textarea";
import { FormattedText } from "./formatted-text";
import { useScrollWhenSelected } from "./use-scroll-when-selected";

interface CardTextProps {
  text: string;
  editing: boolean;
  selected: boolean;
  /** Centers the text, as inside a figure; `className` then sets the box's insets. */
  centered?: boolean;
  /** Shown while there is nothing written. */
  placeholder?: string;
  className?: string;
  onChange(text: string): void;
  onDone(text: string): void;
}

function leaveOnEscape(event: KeyboardEvent<HTMLTextAreaElement>): void {
  if (event.key === "Escape") event.currentTarget.blur();
}

/** The written content of a card or figure, and its editor. */
export function CardText({
  text,
  editing,
  selected,
  centered,
  placeholder,
  className,
  onChange,
  onDone,
}: CardTextProps) {
  const t = useTranslation();
  const scrollable = useScrollWhenSelected(selected);
  const focus = useCallback((field: HTMLTextAreaElement | null) => {
    if (!field) return;
    field.focus();
    // Writing carries on after what is already there.
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);

  if (editing) {
    const area = (
      <Textarea
        ref={focus}
        aria-label={t("canvas.cardText")}
        className={cn(
          "nodrag nowheel resize-none rounded-xl border-0 bg-transparent text-sm md:text-sm dark:bg-transparent",
          centered ? "max-h-full min-h-0 p-0 text-center" : "size-full p-3",
        )}
        defaultValue={text}
        onBlur={(event) => onDone(event.currentTarget.value)}
        onKeyDown={leaveOnEscape}
        onChange={(event) => onChange(event.target.value)}
      />
    );
    return centered ? (
      <div className={cn("absolute flex flex-col justify-center", className)}>{area}</div>
    ) : (
      area
    );
  }

  return (
    <div
      ref={scrollable}
      className={cn(
        "nowheel overflow-clip break-words whitespace-pre-wrap",
        // A margin around the text centers it without cutting off its start when it scrolls.
        centered ? "absolute flex flex-col text-center" : "relative size-full p-3",
        className,
      )}
    >
      {text ? (
        <span className={cn(centered && "my-auto")}>
          <FormattedText text={text} />
        </span>
      ) : (
        <span className={cn("text-muted-foreground", centered && "my-auto")}>
          {placeholder}
        </span>
      )}
    </div>
  );
}
