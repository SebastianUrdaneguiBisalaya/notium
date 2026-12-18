import { Link } from "@tanstack/react-router";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import logo from "../../../../public/notium-logo.png";

interface StatusPageProps {
  label: string;
  description: string;
}

/** A full-window recovery page with colors that stay independent of the selected theme. */
export function StatusPage({ label, description }: StatusPageProps) {
  const t = useTranslation();

  return (
    <main className="grid min-h-dvh w-full place-items-center bg-black px-6 py-12 text-white scheme-dark">
      <section className="flex w-full max-w-md flex-col items-center text-center">
        <img
          src={logo}
          alt="Notium"
          width={96}
          height={96}
          className="mb-10 size-24 rounded-3xl"
        />
        <p className="mb-3 text-xs font-medium tracking-[0.16em] text-zinc-400 uppercase">
          {label}
        </p>
        <h1 className="text-5xl font-semibold tracking-tight sm:text-6xl">
          {t("status.oops")}
        </h1>
        <p className="mt-5 max-w-sm text-sm leading-7 text-zinc-400 sm:text-base">
          {description}
        </p>
        <Button
          render={<Link to="/" />}
          nativeButton={false}
          size="lg"
          className="mt-8 bg-white px-6 text-black hover:bg-zinc-200 focus-visible:ring-white/50 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
        >
          {t("status.goHome")}
        </Button>
      </section>
    </main>
  );
}
