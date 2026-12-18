import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router";
import type { Router, RouterHistory } from "@tanstack/react-router";
import { preferencesQuery } from "./features/preferences/queries";
import { AppLayout } from "./layouts/app-layout";
import { queryClient } from "./lib/client";
import { AttachmentsPage } from "./pages/attachments";
import { CanvasPage } from "./pages/canvas";
import { DocumentPage } from "./pages/document";
import { ErrorPage } from "./pages/error";
import { GraphPage } from "./pages/graph";
import { HomePage } from "./pages/home";
import { NotFoundPage } from "./pages/not-found";
import { OnboardingPage } from "./pages/onboarding";
import { TrashPage } from "./pages/trash";

const rootRoute = createRootRoute({
  notFoundComponent: NotFoundPage,
  errorComponent: ErrorPage,
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  component: AppLayout,
  beforeLoad: async () => {
    const saved = await queryClient.ensureQueryData(preferencesQuery);
    if (!saved.onboardingCompleted) throw redirect({ to: "/onboarding", replace: true });
  },
});

const homeRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/",
  component: HomePage,
});
const canvasRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/canvases/$canvasId",
  component: CanvasPage,
});
const graphRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/graph",
  component: GraphPage,
});
const attachmentsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/attachments",
  component: AttachmentsPage,
});
const trashRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/trash",
  component: TrashPage,
});
const documentRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/documents/$documentId",
  component: DocumentPage,
});
const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/onboarding",
  component: OnboardingPage,
  beforeLoad: async () => {
    const saved = await queryClient.ensureQueryData(preferencesQuery);
    if (saved.onboardingCompleted) throw redirect({ to: "/", replace: true });
    return { saved };
  },
});
const routeTree = rootRoute.addChildren([
  appRoute.addChildren([
    homeRoute,
    documentRoute,
    canvasRoute,
    graphRoute,
    attachmentsRoute,
    trashRoute,
  ]),
  onboardingRoute,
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
