import { Link, Outlet } from "@tanstack/react-router";
import { useTranslation } from "@notium/i18n/react";

export function AppLayout() {
  const t = useTranslation();

  return (
    <div className="flex min-h-screen flex-col">
      <nav aria-label={t("navigation.label")} className="flex gap-4 border-b p-4 text-sm">
        <Link
          to="/"
          className="rounded-sm focus-visible:outline-2"
          activeProps={{ className: "font-semibold" }}
          activeOptions={{ exact: true }}
        >
          {t("navigation.home")}
        </Link>
        <Link
          to="/onboarding"
          className="rounded-sm focus-visible:outline-2"
          activeProps={{ className: "font-semibold" }}
        >
          {t("navigation.getStarted")}
        </Link>
      </nav>
      <main className="grid flex-1 place-items-center p-6">
        <Outlet />
      </main>
    </div>
  );
}
