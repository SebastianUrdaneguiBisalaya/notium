import { cn } from "cn";
import { useCallback } from "react";
import type { KeyboardEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Textarea } from "@notium/ui/components/textarea";
import { FormattedText } from "./formatted-text";

interface CardTextProps {
  text: string;
  editing: boolean;
  /** Centers the text, as inside a figure. */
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
  centered,
  placeholder,
  className,
  onChange,
  onDone,
}: CardTextProps) {
  const t = useTranslation();
  const focus = useCallback((field: HTMLTextAreaElement | null) => field?.focus(), []);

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
      <div className={cn("relative flex size-full items-center", className)}>{area}</div>
    ) : (
      area
    );
  }

  return (
    <div
      className={cn(
        "nowheel relative size-full overflow-auto break-words whitespace-pre-wrap",
        centered ? "flex items-center justify-center text-center" : "p-3",
        className,
      )}
    >
      {text ? (
        <span>
          <FormattedText text={text} />
        </span>
      ) : (
        <span className="text-muted-foreground">{placeholder}</span>
      )}
    </div>
  );
}
