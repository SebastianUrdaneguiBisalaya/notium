import type { ReactNode } from "react";

/** A desktop window with the macOS traffic lights, around an app mockup. */
export function WindowFrame({ children }: { children: ReactNode }) {
  return (
    <div
      data-reveal
      data-mockup
      className="rounded-2xl border bg-muted p-1.5 shadow-2xl shadow-foreground/10 sm:p-2"
    >
      <div className="overflow-hidden rounded-xl border bg-background">
        <div aria-hidden className="flex gap-1.5 border-b px-4 py-3">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </div>
        {children}
      </div>
    </div>
  );
}
