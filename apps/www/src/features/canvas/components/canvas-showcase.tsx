import dynamic from "next/dynamic";
import { useTranslation } from "@notium/i18n/react";
import { LazyMount } from "../../../components/lazy-mount";
import { WindowFrame } from "../../../components/window-frame";
import { AppWindow } from "../../app-preview/components/app-window";
import { ScaledScreen } from "../../app-preview/components/scaled-screen";

const StudyBoard = dynamic(
  () => import("./study-board").then((module) => module.StudyBoard),
  { ssr: false },
);

export function CanvasShowcase() {
  const t = useTranslation();
  return (
    <section
      id="canvas"
      className="mx-auto w-full max-w-[74rem] px-5 pb-[clamp(80px,10vw,136px)] sm:px-8"
    >
      <div data-reveal className="mb-12">
        <h2 className="max-w-[15em] text-[clamp(32px,3.6vw,50px)] leading-[1.08] font-semibold tracking-tight text-balance">
          {t("www.study.heading")}
        </h2>
        <p className="mt-3.5 max-w-[34em] text-muted-foreground">{t("www.study.body")}</p>
      </div>
      <WindowFrame>
        <ScaledScreen>
          {(compact, scale) => (
            <AppWindow
              compact={compact}
              canvas={{
                title: "www.study.canvas",
                content: (
                  // Undoes the window scale: React Flow misplaces edges inside one.
                  <div
                    className="origin-top-left"
                    style={{
                      width: `${scale * 100}%`,
                      height: `${scale * 100}%`,
                      transform: `scale(${1 / scale})`,
                    }}
                  >
                    <LazyMount>
                      <StudyBoard />
                    </LazyMount>
                  </div>
                ),
              }}
            />
          )}
        </ScaledScreen>
      </WindowFrame>
    </section>
  );
}
