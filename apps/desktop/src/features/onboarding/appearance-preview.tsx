import type { ComponentProps, CSSProperties } from "react";
import { QuestionnaireChoice } from "@notium/ui/components/questionnaire";
import { Skeleton } from "@notium/ui/components/skeleton";
import type { Appearance } from "../preferences/system";

interface AppearancePreviewProps {
  appearance: Appearance;
  color: string | null;
}

function AppearancePreview({ appearance, color }: AppearancePreviewProps) {
  const style: CSSProperties & { "--palette-color": string | undefined } = {
    "--palette-color": color ?? undefined,
  };

  return (
    <div
      aria-hidden="true"
      style={style}
      className={`interface-preview grid h-17 w-full grid-cols-[1fr_2fr] overflow-hidden rounded-md border bg-background ${appearance === "dark" ? "dark" : ""} ${color === null ? "" : "interface-palette"}`}
    >
      <div className="flex flex-col gap-1.5 border-r bg-sidebar p-2">
        <Skeleton className="h-1.5 w-3/4 animate-none bg-sidebar-primary" />
        <Skeleton className="h-1 w-full animate-none bg-sidebar-accent" />
        <Skeleton className="h-1 w-2/3 animate-none bg-sidebar-accent" />
      </div>
      <div className="flex flex-col gap-1.5 p-2">
        <Skeleton className="h-2 w-3/5 animate-none bg-primary" />
        <Skeleton className="h-1.5 w-4/5 animate-none bg-secondary" />
        <Skeleton className="h-1.5 w-2/3 animate-none bg-accent" />
      </div>
    </div>
  );
}

type PreviewChoiceProps = AppearancePreviewProps &
  Pick<
    ComponentProps<typeof QuestionnaireChoice>,
    "value" | "checked" | "onChange" | "children"
  >;

/** Keeps the miniature outside the choice label while the whole card remains selectable. */
export function PreviewChoice({ appearance, color, ...choice }: PreviewChoiceProps) {
  return (
    <div className="relative">
      <QuestionnaireChoice
        className="h-full pb-22 motion-reduce:transition-none"
        {...choice}
      />
      <div className="pointer-events-none absolute inset-x-3 bottom-3">
        <AppearancePreview appearance={appearance} color={color} />
      </div>
    </div>
  );
}
