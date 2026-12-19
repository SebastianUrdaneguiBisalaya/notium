import { useTranslation } from "@notium/i18n/react";
import { AttachmentsMockup } from "../../attachments/components/attachments-mockup";
import { SlashMenuMockup } from "../../editor/components/slash-menu-mockup";
import { GraphMockup } from "../../graph/components/graph-mockup";
import { PaletteMockup } from "../../preferences/components/palette-mockup";
import { ImportMockup } from "../../transfer/components/import-mockup";
import { TrashMockup } from "../../trash/components/trash-mockup";

const features = [
  { id: "editor", Mockup: SlashMenuMockup },
  { id: "graph", Mockup: GraphMockup },
  { id: "import", Mockup: ImportMockup },
  { id: "trash", Mockup: TrashMockup },
  { id: "attachments", Mockup: AttachmentsMockup },
  { id: "palette", Mockup: PaletteMockup },
] as const;

export function MoreFeatures() {
  const t = useTranslation();
  return (
    <section className="p-2.5">
      <div className="rounded-[20px] bg-muted py-[clamp(64px,8vw,104px)]">
        <div className="mx-auto w-full max-w-[74rem] px-3 sm:px-8">
          <h2
            data-reveal
            className="text-center text-[clamp(32px,3.6vw,50px)] leading-[1.08] font-semibold tracking-tight text-balance"
          >
            {t("www.more.heading")}
          </h2>
          <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {features.map(({ id, Mockup }) => (
              <article
                key={id}
                data-reveal
                className="flex min-w-0 flex-col gap-5 rounded-xl border bg-background p-4 sm:p-6"
              >
                <div>
                  <h3 className="text-xl font-semibold tracking-tight">
                    {t(`www.more.${id}.title`)}
                  </h3>
                  <p className="mt-2 text-[15px] text-muted-foreground">
                    {t(`www.more.${id}.body`)}
                  </p>
                </div>
                <div className="mt-auto">
                  <Mockup />
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
