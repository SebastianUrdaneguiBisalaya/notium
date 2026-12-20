"use client";

import type { Locale } from "@notium/i18n";
import { I18nProvider } from "@notium/i18n/react";
import { SmoothScroll } from "../../../components/smooth-scroll";
import { CanvasShowcase } from "../../canvas/components/canvas-showcase";
import { Download } from "../../download/components/download";
import { Faq } from "../../faq/components/faq";
import { SiteFooter } from "../../footer/components/site-footer";
import { Hero } from "../../hero/components/hero";
import { SiteHeader } from "../../navigation/components/site-header";
import { Principles } from "../../principles/components/principles";
import { Shortcuts } from "../../shortcuts/components/shortcuts";
import { Features } from "../../showcase/components/features";
import { MoreFeatures } from "../../showcase/components/more-features";

export function Landing({ locale }: { locale: Locale }) {
  return (
    <I18nProvider locale={locale}>
      <SiteHeader />
      <SmoothScroll>
        <main id="top" className="overflow-x-clip pt-16">
          <Hero />
          <Principles />
          <Features />
          <CanvasShowcase />
          <MoreFeatures />
          <Shortcuts />
          <Faq />
          <Download />
        </main>
        <SiteFooter />
      </SmoothScroll>
    </I18nProvider>
  );
}
