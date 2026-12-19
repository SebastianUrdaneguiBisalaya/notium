import { useTranslation } from "@notium/i18n/react";
import { Kbd } from "@notium/ui/components/kbd";

const shortcuts = [
  { label: "www.shortcuts.search", keys: "⌘ K" },
  { label: "www.shortcuts.note", keys: "⌘ N" },
  { label: "www.shortcuts.folder", keys: "⇧ ⌘ N" },
  { label: "www.shortcuts.canvas", keys: "⌥ ⌘ N" },
  { label: "www.shortcuts.graph", keys: "⌘ G" },
  { label: "www.shortcuts.sidebar", keys: "⌘ B" },
] as const;

export function Shortcuts() {
  const t = useTranslation();
  return (
    <section className="mx-auto grid w-full max-w-[74rem] grid-cols-1 gap-10 px-5 pt-[clamp(80px,10vw,136px)] sm:px-8 lg:grid-cols-[5fr_7fr] lg:gap-18">
      <div data-reveal>
        <h2 className="text-[clamp(32px,3.6vw,50px)] leading-[1.08] font-semibold tracking-tight text-balance">
          {t("www.shortcuts.heading")}
        </h2>
        <p className="mt-3.5 max-w-[26em] text-muted-foreground">
          {t("www.shortcuts.body")}
        </p>
      </div>
      <div data-reveal className="grid content-start gap-x-8 sm:grid-cols-2">
        {shortcuts.map(({ label, keys }) => (
          <div
            key={label}
            className="flex min-h-13 items-center justify-between gap-3 border-t"
          >
            <span>{t(label)}</span>
            <Kbd className="h-7 border border-b-2 bg-background px-2 text-[13px] text-foreground">
              {keys}
            </Kbd>
          </div>
        ))}
      </div>
    </section>
  );
}
