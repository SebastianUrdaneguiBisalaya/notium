import { useTranslation } from "@notium/i18n/react";

const principles = [
  { title: "www.principle.local.title", body: "www.principle.local.body" },
  { title: "www.principle.history.title", body: "www.principle.history.body" },
  { title: "www.principle.portable.title", body: "www.principle.portable.body" },
] as const;

export function Principles() {
  const t = useTranslation();
  return (
    <section
      id="format"
      className="mx-auto w-full max-w-[74rem] px-5 py-[clamp(80px,10vw,136px)] sm:px-8"
    >
      <p
        data-reveal
        className="max-w-[22em] text-[clamp(27px,3.3vw,44px)] leading-tight font-semibold tracking-tight"
      >
        {t("www.format.lead")}{" "}
        <span className="text-muted-foreground">{t("www.format.detail")}</span>
      </p>
      <div className="mt-16 grid gap-8 md:grid-cols-3">
        {principles.map(({ title, body }) => (
          <div key={title} data-reveal className="border-t border-foreground pt-4">
            <h3 className="text-xl font-semibold tracking-tight">{t(title)}</h3>
            <p className="mt-2 text-muted-foreground">{t(body)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
