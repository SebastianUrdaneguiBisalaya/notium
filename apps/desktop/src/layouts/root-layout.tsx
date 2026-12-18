import { useQuery } from "@tanstack/react-query";
import { Link, Outlet } from "@tanstack/react-router";
import { Toaster } from "@notium/ui/components/toast";
import { preferencesQueryOptions } from "../lib/preferences";

export function RootLayout() {
  // Hydrates the shared preference cache, including the notification language.
  useQuery(preferencesQueryOptions);

  return (
    <Toaster>
      <div className="flex min-h-screen flex-col">
        <nav aria-label="Main navigation" className="flex gap-4 border-b p-4 text-sm">
          <Link
            to="/"
            className="rounded-sm focus-visible:outline-2"
            activeProps={{ className: "font-semibold" }}
            activeOptions={{ exact: true }}
          >
            Home
          </Link>
          <Link
            to="/onboarding"
            className="rounded-sm focus-visible:outline-2"
            activeProps={{ className: "font-semibold" }}
          >
            Get started
          </Link>
        </nav>
        <main className="grid flex-1 place-items-center p-6">
          <Outlet />
        </main>
      </div>
    </Toaster>
  );
}
