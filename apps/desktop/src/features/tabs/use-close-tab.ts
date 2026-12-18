import { useNavigate, useRouter } from "@tanstack/react-router";
import { useTabs } from "./store";

/** Closes a tab and, if it was on screen, shows its neighbor like a browser does. */
export function useCloseTab() {
  const navigate = useNavigate();
  const router = useRouter();

  return (documentId: string | null): void => {
    const { tabs, close } = useTabs.getState();
    const index = tabs.findIndex((tab) => (tab?.documentId ?? null) === documentId);
    if (index < 0) return;
    close(index);
    const path = documentId === null ? "/" : `/documents/${documentId}`;
    if (router.state.location.pathname !== path) return;
    const next = tabs[index + 1] ?? tabs[index - 1];
    if (next) {
      void navigate({
        to: "/documents/$documentId",
        params: { documentId: next.documentId },
      });
    } else {
      void navigate({ to: "/" });
    }
  };
}
