import { AppleDark, AppleLight, Windows } from "@ridemountainpig/svgl-react";
import { useTranslation } from "@notium/i18n/react";
import { LinkButton } from "../../../components/link-button";
import { downloads } from "../../../lib/links";

export function Download() {
  const t = useTranslation();
  return (
    <section
      id="download"
      className="border-t px-5 py-[clamp(72px,9vw,120px)] text-center"
    >
      <div data-reveal>
        <h2 className="text-[clamp(36px,4.8vw,66px)] leading-[1.08] font-semibold tracking-tight text-balance">
          {t("www.download.heading")}
        </h2>
        <p className="mt-4 text-lg text-muted-foreground">{t("www.download.body")}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-2.5">
          <LinkButton href={downloads.appleSilicon}>
            <AppleDark aria-hidden />
            {t("www.download.appleSilicon")}
          </LinkButton>
          <LinkButton href={downloads.appleIntel} variant="outline">
            <AppleLight aria-hidden />
            {t("www.download.appleIntel")}
          </LinkButton>
          <LinkButton href={downloads.windows} variant="outline">
            <Windows aria-hidden />
            {t("www.download.windows")}
          </LinkButton>
        </div>
      </div>
    </section>
  );
}
