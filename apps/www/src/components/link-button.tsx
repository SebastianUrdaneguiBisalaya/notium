import { cn } from "cn";
import type { ReactNode } from "react";
import { Button } from "@notium/ui/components/button";
import { externalLinkProps } from "../lib/links";

/** A link styled as the landing page's call to action. */
export function LinkButton({
  href,
  variant = "default",
  className,
  children,
}: {
  href: string;
  variant?: "default" | "outline";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Button
      nativeButton={false}
      // The label is the button's content, which is rendered inside the anchor.
      // oxlint-disable-next-line jsx-a11y/control-has-associated-label
      render={<a href={href} {...externalLinkProps(href)} />}
      variant={variant}
      size="lg"
      className={cn(
        "h-11 gap-2 rounded-lg px-5 text-[15px] font-semibold",
        variant === "default"
          ? "hover:bg-foreground"
          : "bg-background/85 hover:border-foreground hover:bg-background",
        className,
      )}
    >
      {children}
    </Button>
  );
}
