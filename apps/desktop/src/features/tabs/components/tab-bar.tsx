import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { PlusIcon, XIcon } from "lucide-react";
import type { ReactElement } from "react";
import { useTranslation } from "@notium/i18n/react";
import { documentsQueryOptions, useQuery } from "@notium/query";
import { Button } from "@notium/ui/components/button";
import { libraryTransport } from "../../../lib/transport";
import { useTabs } from "../store";
import type { DocumentRef, Tab } from "../store";

/** The flared bottom corners that join the active tab to the page below it. */
const activeTabShape = cn(
  "bg-background text-foreground",
  "before:absolute before:bottom-0 before:-left-3 before:size-3 before:bg-[radial-gradient(circle_at_top_left,transparent_0.72rem,var(--background)_0.75rem)]",
  "after:absolute after:-right-3 after:bottom-0 after:size-3 after:bg-[radial-gradient(circle_at_top_right,transparent_0.72rem,var(--background)_0.75rem)]",
);

interface TabItemProps {
  title: string;
  active: boolean;
  link: ReactElement;
  onClose(): void;
}

function TabItem({ title, active, link, onClose }: TabItemProps) {
  const t = useTranslation();

  return (
    <li
      className={cn(
        "relative flex h-9 max-w-56 min-w-0 flex-1 items-center rounded-t-xl pr-1",
        active ? activeTabShape : "text-muted-foreground hover:bg-background/50",
      )}
      onAuxClick={(event) => {
        if (event.button === 1) onClose();
      }}
    >
      <Button
        nativeButton={false}
        variant="ghost"
        className="min-w-0 flex-1 justify-start hover:bg-transparent dark:hover:bg-transparent"
        aria-current={active ? "page" : undefined}
        title={title}
        render={link}
      >
        <span className="truncate">{title}</span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={t("tabs.close").replace("{title}", title)}
        onClick={onClose}
      >
        <XIcon />
      </Button>
    </li>
  );
}

interface DocumentTabProps {
  document: DocumentRef;
  active: boolean;
  onClose(): void;
}

function DocumentTab({ document, active, onClose }: DocumentTabProps) {
  const t = useTranslation();
  const documents = useQuery(
    documentsQueryOptions(libraryTransport, document.workspaceId),
  );
  const title =
    documents.data?.find((summary) => summary.id === document.documentId)?.title ??
    t("library.untitledDocument");

  return (
    <TabItem
      title={title}
      active={active}
      onClose={onClose}
      link={
        <Link to="/documents/$documentId" params={{ documentId: document.documentId }} />
      }
    />
  );
}

export function TabBar() {
  const t = useTranslation();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const tabs = useTabs((state) => state.tabs);
  const openBlank = useTabs((state) => state.openBlank);
  const close = useTabs((state) => state.close);

  const isActive = (tab: Tab): boolean =>
    pathname === (tab ? `/documents/${tab.documentId}` : "/");

  function show(tab: Tab): void {
    if (tab) {
      void navigate({
        to: "/documents/$documentId",
        params: { documentId: tab.documentId },
      });
    } else {
      void navigate({ to: "/" });
    }
  }

  function closeTab(index: number): void {
    const closed = tabs[index];
    close(index);
    // Like a browser, closing the current tab moves to the right one, then the left.
    if (closed !== undefined && isActive(closed)) {
      show(tabs[index + 1] ?? tabs[index - 1] ?? null);
    }
  }

  return (
    <nav aria-label={t("tabs.label")} className="flex min-w-0 flex-1 items-end gap-2">
      <ul className="flex min-w-0 items-end gap-1 pl-3">
        {tabs.map((tab, index) =>
          tab ? (
            <DocumentTab
              key={tab.documentId}
              document={tab}
              active={isActive(tab)}
              onClose={() => closeTab(index)}
            />
          ) : (
            <TabItem
              key="new"
              title={t("tabs.newTab")}
              active={isActive(tab)}
              onClose={() => closeTab(index)}
              link={<Link to="/" />}
            />
          ),
        )}
      </ul>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="mb-1"
        aria-label={t("tabs.open")}
        onClick={() => {
          openBlank();
          show(null);
        }}
      >
        <PlusIcon />
      </Button>
    </nav>
  );
}
