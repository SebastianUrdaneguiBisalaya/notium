import { cn } from "cn";
import type { CSSProperties } from "react";
import { Skeleton } from "@notium/ui/components/skeleton";
import type { Appearance } from "../system";

interface InterfacePreviewProps {
  appearance: Appearance;
  color: string | null;
  className?: string;
}

/** The same miniature interface appears in onboarding and appearance settings. */
export function InterfacePreview({
  appearance,
  color,
  className,
}: InterfacePreviewProps) {
  const style: CSSProperties & { "--palette-color"?: string } = {
    "--palette-color": color ?? undefined,
  };

  return (
    <div
      aria-hidden="true"
      style={style}
      className={cn(
        "interface-preview pointer-events-none grid h-17 grid-cols-[1fr_2fr] overflow-hidden rounded-md border bg-background",
        appearance === "dark" && "dark",
        color !== null && "interface-palette",
        className,
      )}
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
