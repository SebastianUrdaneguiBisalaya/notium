import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { PlusIcon, XIcon } from "lucide-react";
import { useCallback, useState } from "react";
import type { FormEvent, ReactElement } from "react";
import { useTranslation } from "@notium/i18n/react";
import {
  canvasesQueryOptions,
  documentsQueryOptions,
  renameCanvasOptions,
  renameDocumentOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@notium/query";
import { Button } from "@notium/ui/components/button";
import { Input } from "@notium/ui/components/input";
import { libraryTransport } from "../../../lib/transport";
import { tabPath, tabRoute } from "../route";
import { useTabs } from "../store";
import type { DocumentRef, Tab } from "../store";
import { useCloseTab } from "../use-close-tab";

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
  /** Allows renaming by clicking the active tab. */
  onRename?(title: string): void;
}

function TabItem({ title, active, link, onClose, onRename }: TabItemProps) {
  const t = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  // Stable, so the text is only selected when the field appears.
  const selectTitle = useCallback(
    (input: HTMLInputElement | null) => input?.select(),
    [],
  );

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const next = draft?.trim();
    if (next && next !== title) onRename?.(next);
    setDraft(null);
  }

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
      {draft === null ? (
        <Button
          nativeButton={false}
          variant="ghost"
          className="min-w-0 flex-1 justify-start hover:bg-transparent dark:hover:bg-transparent"
          aria-current={active ? "page" : undefined}
          title={title}
          render={link}
          onClick={(event) => {
            if (active && onRename) {
              event.preventDefault();
              setDraft(title);
            }
          }}
        >
          <span className="truncate">{title}</span>
        </Button>
      ) : (
        <form onSubmit={submit} className="min-w-0 flex-1">
          <Input
            aria-label={t("library.documentName")}
            ref={selectTitle}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => setDraft(null)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setDraft(null);
            }}
          />
        </form>
      )}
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

function GraphTab({ active, onClose }: Omit<DocumentTabProps, "document">) {
  const t = useTranslation();
  return (
    <TabItem
      title={t("graph.title")}
      active={active}
      onClose={onClose}
      link={<Link to="/graph" />}
    />
  );
}

function DocumentTab({ document, active, onClose }: DocumentTabProps) {
  const t = useTranslation();
  const isCanvas = document.kind === "canvas";
  const documents = useQuery({
    ...documentsQueryOptions(libraryTransport, document.workspaceId),
    enabled: !isCanvas,
  });
  const canvases = useQuery({
    ...canvasesQueryOptions(libraryTransport, document.workspaceId),
    enabled: isCanvas,
  });
  const client = useQueryClient();
  const rename = useMutation(renameDocumentOptions(libraryTransport, client));
  const renameCanvas = useMutation(renameCanvasOptions(libraryTransport, client));
  const list = isCanvas ? canvases.data : documents.data;
  const title =
    list?.find((summary) => summary.id === document.documentId)?.title ??
    t(isCanvas ? "canvas.untitled" : "library.untitledDocument");

  return (
    <TabItem
      title={title}
      active={active}
      onClose={onClose}
      onRename={(next) => {
        const { workspaceId, documentId } = document;
        if (isCanvas) {
          renameCanvas.mutate({ workspaceId, canvasId: documentId, title: next });
        } else {
          rename.mutate({ workspaceId, documentId, title: next });
        }
      }}
      link={<Link {...tabRoute(document)} />}
    />
  );
}

export function TabBar() {
  const t = useTranslation();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const tabs = useTabs((state) => state.tabs);
  const openBlank = useTabs((state) => state.openBlank);
  const closeTab = useCloseTab();

  const isActive = (tab: Tab): boolean => pathname === tabPath(tab);

  return (
    <nav aria-label={t("tabs.label")} className="flex min-w-0 flex-1 items-end gap-2">
      <ul className="flex min-w-0 items-end gap-1 pl-3">
        {tabs.map((tab) =>
          tab?.kind === "graph" ? (
            <GraphTab
              key={tab.documentId}
              active={isActive(tab)}
              onClose={() => closeTab(tab.documentId)}
            />
          ) : tab ? (
            <DocumentTab
              key={tab.documentId}
              document={tab}
              active={isActive(tab)}
              onClose={() => closeTab(tab.documentId)}
            />
          ) : (
            <TabItem
              key="new"
              title={t("tabs.newTab")}
              active={isActive(tab)}
              onClose={() => closeTab(null)}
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
          void navigate({ to: "/" });
        }}
      >
        <PlusIcon />
      </Button>
    </nav>
  );
}
