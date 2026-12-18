import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import type { Router, RouterHistory } from "@tanstack/react-router";
import { AppLayout } from "./layouts/app-layout";
import { ErrorPage } from "./pages/error";
import { HomePage } from "./pages/home";
import { NotFoundPage } from "./pages/not-found";
import { OnboardingPage } from "./pages/onboarding";

const rootRoute = createRootRoute({
  notFoundComponent: NotFoundPage,
  errorComponent: ErrorPage,
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  component: AppLayout,
});

const homeRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/",
  component: HomePage,
});
const onboardingRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/onboarding",
  component: OnboardingPage,
});
const routeTree = rootRoute.addChildren([
  appRoute.addChildren([homeRoute, onboardingRoute]),
]);
type AppRouter = Router<typeof routeTree>;

/** Hash routes also reload correctly from the packaged Tauri asset protocol. */
export function createAppRouter(history: RouterHistory = createHashHistory()): AppRouter {
  return createRouter({ routeTree, history, notFoundMode: "root" });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: AppRouter;
  }
}
