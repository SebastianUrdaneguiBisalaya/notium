import { cn } from "cn";
import type { ReactNode } from "react";

/** The white surface that holds a piece of the app inside a feature card. */
export function MockupFrame({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-mockup
      className={cn(
        "relative min-w-0 overflow-hidden rounded-xl border bg-background text-sm shadow-lg shadow-foreground/5",
        className,
      )}
    >
      {children}
    </div>
  );
}
