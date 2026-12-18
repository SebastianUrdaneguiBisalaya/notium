import { useNavigate, useRouter } from "@tanstack/react-router";
import { tabPath, tabRoute } from "./route";
import { useTabs } from "./store";

/** Closes a tab and, if it was on screen, shows the one before it, or else after it. */
export function useCloseTab() {
  const navigate = useNavigate();
  const router = useRouter();

  return (documentId: string | null): void => {
    const { tabs, close } = useTabs.getState();
    const index = tabs.findIndex((tab) => (tab?.documentId ?? null) === documentId);
    if (index < 0) return;
    if (router.state.location.pathname !== tabPath(tabs[index] ?? null)) {
      close(documentId);
      return;
    }
    const next = tabs[index - 1] ?? tabs[index + 1];
    const shown = navigate(tabRoute(next ?? null));
    // Removed only once it is off screen: a note page without a tab redirects home.
    void shown.then(() => close(documentId));
  };
}
