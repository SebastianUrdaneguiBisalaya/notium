import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
} from "@tanstack/react-router";
import type { Router, RouterHistory } from "@tanstack/react-router";
import { RootLayout } from "./layouts/root-layout";
import { HomePage } from "./pages/home";
import { OnboardingPage } from "./pages/onboarding";

function NotFoundPage() {
  return (
    <p>
      Page not found.{" "}
      <Link to="/" className="underline">
        Go Home
      </Link>
    </p>
  );
}

function RouteErrorPage() {
  return (
    <p>
      This page could not be opened.{" "}
      <Link to="/" className="underline">
        Go Home
      </Link>
    </p>
  );
}

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
  errorComponent: RouteErrorPage,
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: HomePage,
});
const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/onboarding",
  component: OnboardingPage,
});
const routeTree = rootRoute.addChildren([homeRoute, onboardingRoute]);
type AppRouter = Router<typeof routeTree>;

/** Hash routes also reload correctly from the packaged Tauri asset protocol. */
export function createAppRouter(history: RouterHistory = createHashHistory()): AppRouter {
  return createRouter({ routeTree, history });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: AppRouter;
  }
}
