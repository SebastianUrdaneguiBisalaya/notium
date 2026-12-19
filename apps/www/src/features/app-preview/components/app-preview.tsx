import { useTranslation } from "@notium/i18n/react";
import { AppWindow } from "./app-window";
import { ScaledScreen } from "./scaled-screen";

export function AppPreview() {
  const t = useTranslation();
  return (
    <section
      aria-label={t("www.app.label")}
      className="mx-auto w-full max-w-[74rem] px-3 pt-[clamp(48px,7vw,96px)] sm:px-8"
    >
      <div
        data-reveal
        data-mockup
        className="rounded-2xl border bg-muted p-1.5 shadow-2xl shadow-foreground/10 sm:p-2"
      >
        <div className="overflow-hidden rounded-xl border bg-background">
          <div aria-hidden className="flex gap-1.5 border-b px-4 py-3">
            <span className="size-2.5 rounded-full bg-border" />
            <span className="size-2.5 rounded-full bg-border" />
            <span className="size-2.5 rounded-full bg-border" />
          </div>
          <ScaledScreen>{(compact) => <AppWindow compact={compact} />}</ScaledScreen>
        </div>
      </div>
    </section>
  );
}
