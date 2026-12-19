import { cn } from "cn";
import { useTranslation } from "@notium/i18n/react";
import { BacklinksMockup } from "../../backlinks/components/backlinks-mockup";
import { CanvasMockup } from "../../canvas/components/canvas-mockup";
import { HistoryMockup } from "../../history/components/history-mockup";
import { SearchMockup } from "../../search/components/search-mockup";

const features = [
  { id: "history", Mockup: HistoryMockup, span: "lg:col-span-7" },
  { id: "links", Mockup: BacklinksMockup, span: "lg:col-span-5" },
  { id: "search", Mockup: SearchMockup, span: "lg:col-span-5" },
  { id: "canvas", Mockup: CanvasMockup, span: "lg:col-span-7" },
] as const;

export function Features() {
  const t = useTranslation();
  return (
    <section
      id="features"
      className="mx-auto w-full max-w-[74rem] px-5 pb-[clamp(80px,10vw,136px)] sm:px-8"
    >
      <h2
        data-reveal
        className="mb-12 max-w-[15em] text-[clamp(32px,3.6vw,50px)] leading-[1.08] font-semibold tracking-tight text-balance"
      >
        {t("www.features.heading")}
      </h2>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {features.map(({ id, Mockup, span }) => (
          <article
            key={id}
            data-reveal
            className={cn(
              "flex min-w-0 flex-col gap-7 rounded-2xl bg-muted p-4 sm:p-8",
              span,
            )}
          >
            <div>
              <h3 className="text-xl font-semibold tracking-tight">
                {t(`www.feature.${id}.title`)}
              </h3>
              <p className="mt-2 max-w-[34em] text-muted-foreground">
                {t(`www.feature.${id}.body`)}
              </p>
            </div>
            <Mockup />
          </article>
        ))}
      </div>
    </section>
  );
}
