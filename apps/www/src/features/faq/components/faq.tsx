import { useTranslation } from "@notium/i18n/react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@notium/ui/components/accordion";

const questions = ["account", "storage", "sync", "leave", "cost"] as const;

export function Faq() {
  const t = useTranslation();
  return (
    <section
      id="faq"
      className="mx-auto grid w-full max-w-[74rem] grid-cols-1 gap-10 px-5 py-[clamp(80px,10vw,136px)] sm:px-8 lg:grid-cols-[5fr_7fr] lg:gap-18"
    >
      <h2
        data-reveal
        className="text-[clamp(32px,3.6vw,50px)] leading-[1.08] font-semibold tracking-tight text-balance"
      >
        {t("www.faq.heading")}
      </h2>
      <div data-reveal>
        <Accordion keepMounted defaultValue={["account"]} className="border-y">
          {questions.map((id) => (
            <AccordionItem key={id} value={id}>
              <AccordionTrigger className="py-5 text-[17px] font-semibold">
                {t(`www.faq.${id}.q`)}
              </AccordionTrigger>
              <AccordionContent className="text-base text-muted-foreground">
                <p className="max-w-[40em]">{t(`www.faq.${id}.a`)}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
