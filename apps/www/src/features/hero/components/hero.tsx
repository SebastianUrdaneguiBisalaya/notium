import { useTranslation } from "@notium/i18n/react";
import { LinkButton } from "../../../components/link-button";
import { repository } from "../../../lib/links";
import { AppPreview } from "../../app-preview/components/app-preview";

export function Hero() {
  const t = useTranslation();
  return (
    <section className="mx-auto w-full max-w-[74rem] px-5 pt-12 sm:px-8">
      <h1 className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 motion-safe:fill-mode-both text-[clamp(40px,5.4vw,76px)] leading-[1.02] font-semibold tracking-[-0.05em] text-balance">
        {t("www.hero.line1")}
        <br />
        {t("www.hero.line2")}
      </h1>
      <p className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 motion-safe:fill-mode-both mt-4 max-w-[34em] text-base text-pretty sm:text-lg">
        {t("www.hero.description")}
      </p>
      <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 motion-safe:fill-mode-both mt-10 flex flex-wrap gap-4">
        <LinkButton href="#download">{t("www.hero.download")}</LinkButton>
        <LinkButton href={repository} variant="outline">
          {t("www.hero.github")}
        </LinkButton>
      </div>
      <AppPreview />
    </section>
  );
}
