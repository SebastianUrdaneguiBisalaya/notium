import { GitHubLight } from "@ridemountainpig/svgl-react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import { Brand } from "../../../components/brand";
import { LinkButton } from "../../../components/link-button";
import { externalLinkProps, repository } from "../../../lib/links";

const links = [
  { href: "#features", label: "www.nav.features" },
  { href: "#canvas", label: "www.nav.canvas" },
  { href: "#format", label: "www.nav.files" },
  { href: "#faq", label: "www.nav.faq" },
] as const;

export function SiteHeader() {
  const t = useTranslation();
  return (
    <header className="fixed inset-x-0 top-0 z-40 pt-2">
      <div className="mx-auto w-full max-w-[74rem] px-5 sm:px-8">
        <nav
          aria-label={t("navigation.label")}
          className="flex h-14 items-center gap-3 rounded-2xl border bg-background/80 px-4 shadow-lg shadow-foreground/5 backdrop-blur-md md:gap-8"
        >
          <Brand />
          <div className="hidden gap-7 md:flex">
            {links.map(({ href, label }) => (
              <a
                key={href}
                href={href}
                className="text-[15px] font-medium text-foreground/70 transition-colors hover:text-foreground"
              >
                {t(label)}
              </a>
            ))}
          </div>
          <span className="flex-1" />
          <div className="flex items-center gap-1">
            <Button
              nativeButton={false}
              variant="ghost"
              size="icon-lg"
              render={
                <a
                  href={repository}
                  aria-label={t("www.nav.github")}
                  {...externalLinkProps(repository)}
                />
              }
            >
              <GitHubLight className="size-5" aria-hidden />
            </Button>
            <LinkButton href="#download" className="h-10 px-4">
              {t("www.nav.download")}
            </LinkButton>
          </div>
        </nav>
      </div>
    </header>
  );
}
