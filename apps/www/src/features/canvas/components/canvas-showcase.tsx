import dynamic from "next/dynamic";
import { useTranslation } from "@notium/i18n/react";
import { LazyMount } from "../../../components/lazy-mount";
import { WindowFrame } from "../../../components/window-frame";

const StudyBoard = dynamic(
  () => import("./study-board").then((module) => module.StudyBoard),
  { ssr: false },
);

export function CanvasShowcase() {
  const t = useTranslation();
  return (
    <section className="mx-auto w-full max-w-[74rem] px-5 pb-[clamp(80px,10vw,136px)] sm:px-8">
      <div data-reveal className="mb-12">
        <h2 className="max-w-[15em] text-[clamp(32px,3.6vw,50px)] leading-[1.08] font-semibold tracking-tight text-balance">
          {t("www.study.heading")}
        </h2>
        <p className="mt-3.5 max-w-[34em] text-muted-foreground">{t("www.study.body")}</p>
      </div>
      <WindowFrame>
        <div className="relative h-[28rem] md:h-[40rem]">
          <LazyMount>
            <StudyBoard />
          </LazyMount>
        </div>
      </WindowFrame>
    </section>
  );
}
