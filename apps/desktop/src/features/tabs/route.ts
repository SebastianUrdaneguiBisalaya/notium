import type { Tab } from "./store";

/** Where a tab leads, for links and navigation. */
export function tabRoute(tab: Tab) {
  if (!tab) return { to: "/" } as const;
  return tab.kind === "canvas"
    ? ({ to: "/canvases/$canvasId", params: { canvasId: tab.documentId } } as const)
    : ({
        to: "/documents/$documentId",
        params: { documentId: tab.documentId },
      } as const);
}

export function tabPath(tab: Tab): string {
  if (!tab) return "/";
  return `/${tab.kind === "canvas" ? "canvases" : "documents"}/${tab.documentId}`;
}
