import { useTranslation } from "@notium/i18n/react";
import { Brand } from "../../../components/brand";
import {
  authorWebsite,
  externalLinkProps,
  releases,
  repository,
} from "../../../lib/links";

const columns = [
  {
    title: "www.footer.product",
    links: [
      { label: "www.nav.features", href: "#features" },
      { label: "www.nav.files", href: "#format" },
      { label: "www.nav.download", href: "#download" },
      { label: "www.footer.releases", href: releases },
    ],
  },
  {
    title: "www.footer.resources",
    links: [
      { label: "www.footer.docs", href: `${repository}#readme` },
      { label: "www.nav.faq", href: "#faq" },
      { label: "www.footer.report", href: `${repository}/issues` },
      {
        label: "www.footer.contributing",
        href: `${repository}/blob/main/CONTRIBUTING.md`,
      },
    ],
  },
  {
    title: "www.footer.legal",
    links: [
      { label: "www.footer.license", href: `${repository}/blob/main/LICENSE` },
      { label: "www.footer.security", href: `${repository}/blob/main/SECURITY.md` },
      { label: "www.footer.conduct", href: `${repository}/blob/main/CODE_OF_CONDUCT.md` },
    ],
  },
] as const;

export function SiteFooter() {
  const t = useTranslation();
  return (
    <footer className="p-2.5">
      <div className="overflow-hidden rounded-[20px] bg-muted">
        <div className="mx-auto grid w-full max-w-[calc(74rem-20px)] grid-cols-2 gap-9 px-2.5 pt-18 pb-14 sm:px-[22px] lg:grid-cols-[2fr_repeat(3,minmax(0,1fr))]">
          <div className="col-span-2 lg:col-span-1">
            <Brand />
            <p className="mt-3 max-w-[22em] text-[15px] text-muted-foreground">
              {t("www.footer.description")}
            </p>
          </div>
          {columns.map((column) => (
            <div key={column.title} className="flex flex-col items-start text-[15px]">
              <strong className="mb-2 text-sm">{t(column.title)}</strong>
              {column.links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  {...externalLinkProps(link.href)}
                  className="py-1.5 text-muted-foreground transition-colors hover:text-foreground"
                >
                  {t(link.label)}
                </a>
              ))}
            </div>
          ))}
        </div>
        <div className="mx-auto w-full max-w-[calc(74rem-20px)] px-2.5 sm:px-[22px]">
          <div className="flex flex-wrap justify-between gap-3 border-t py-5 text-sm text-muted-foreground">
            <span>
              {t("www.footer.createdBy")}{" "}
              <a
                href={authorWebsite}
                {...externalLinkProps(authorWebsite)}
                className="underline underline-offset-4 transition-colors hover:text-foreground"
              >
                Sebastian Urdanegui Bisalaya
              </a>
            </span>
            <a
              href={repository}
              {...externalLinkProps(repository)}
              className="transition-colors hover:text-foreground"
            >
              GitHub
            </a>
          </div>
        </div>
        <div
          aria-hidden
          className="pointer-events-none mx-auto w-full max-w-[calc(74rem-20px)] px-2.5 sm:px-[22px]"
        >
          <div className="@container">
            <p className="-ml-[0.069em] text-[32.85cqw] leading-[0.76] font-bold tracking-[-0.06em] whitespace-nowrap text-foreground/7 select-none">
              notium
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
