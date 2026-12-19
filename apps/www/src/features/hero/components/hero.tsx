import Image from "next/image";
import { useTranslation } from "@notium/i18n/react";
import { LinkButton } from "../../../components/link-button";
import { repository } from "../../../lib/links";

export function Hero() {
  const t = useTranslation();
  return (
    <section className="p-2.5">
      <div className="relative isolate flex flex-col items-center overflow-hidden rounded-[20px] bg-background px-4 pt-12 pb-[clamp(140px,14vw,220px)] text-center">
        <Image
          src="/bg.png"
          alt=""
          width={1920}
          height={821}
          preload
          sizes="(min-width: 768px) 140vw, 250vw"
          className="absolute bottom-0 left-1/2 -z-10 h-full w-full max-w-none -translate-x-1/2 object-cover object-bottom md:h-auto md:w-[max(140%,1100px)]"
        />
        <h1 className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 motion-safe:fill-mode-both text-[clamp(40px,5.4vw,76px)] leading-[1.02] font-semibold tracking-[-0.05em] text-balance">
          {t("www.hero.line1")}
          <br />
          {t("www.hero.line2")}
        </h1>
        <p className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 motion-safe:fill-mode-both mt-4 max-w-[34em] text-base text-pretty sm:text-lg">
          {t("www.hero.description")}
        </p>
        <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 motion-safe:fill-mode-both mt-10 flex flex-wrap justify-center gap-4">
          <LinkButton href="#download">{t("www.hero.download")}</LinkButton>
          <LinkButton href={repository} variant="outline">
            {t("www.hero.github")}
          </LinkButton>
        </div>
      </div>
    </section>
  );
}
