import { cn } from "cn";
import { HistoryIcon, PanelRightIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import type { MessageKey } from "@notium/i18n";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import { Input } from "@notium/ui/components/input";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@notium/ui/components/sidebar";
import { Toggle } from "@notium/ui/components/toggle";
import { BacklinksPanel } from "../../backlinks/components/backlinks-panel";
import { NoteEditor } from "../../editor/components/note-editor";
import { notes } from "../notes";
import type { Note } from "../notes";
import { LibrarySidebar } from "./library-sidebar";

/** The flared bottom corners that join the active tab to the page below it. */
const activeTabShape = cn(
  "bg-background text-foreground",
  "before:absolute before:bottom-0 before:-left-3 before:size-3 before:bg-[radial-gradient(circle_at_top_left,transparent_0.72rem,var(--background)_0.75rem)]",
  "after:absolute after:-right-3 after:bottom-0 after:size-3 after:bg-[radial-gradient(circle_at_top_right,transparent_0.72rem,var(--background)_0.75rem)]",
);

export interface AppCanvas {
  title: MessageKey;
  content: ReactNode;
}

/** The app window. With a canvas, it opens on it until a note is picked. */
export function AppWindow({ compact, canvas }: { compact: boolean; canvas?: AppCanvas }) {
  const t = useTranslation();
  const [note, setNote] = useState<Note>(notes[0]);
  const [sidebar, setSidebar] = useState(true);
  const [backlinks, setBacklinks] = useState(!canvas);
  const [onCanvas, setOnCanvas] = useState(Boolean(canvas));
  const open = onCanvas ? canvas : undefined;
  const title = t(open ? open.title : note.title);
  const showSidebar = sidebar && !compact;
  // Extra open tabs that only dress the window; they cannot be clicked.
  const otherTabs =
    canvas || compact
      ? []
      : notes
          .slice(1)
          .filter(({ id }) => id !== note.id)
          .slice(0, 2);

  return (
    <SidebarProvider
      open={sidebar}
      onOpenChange={setSidebar}
      className="h-full min-h-0 text-left text-sm"
    >
      {showSidebar && (
        <LibrarySidebar
          note={open ? null : note}
          canvas={canvas && { title: canvas.title, active: onCanvas }}
          onOpen={(next) => {
            setNote(next);
            setOnCanvas(false);
          }}
          onOpenCanvas={() => setOnCanvas(true)}
        />
      )}
      <SidebarInset className="min-h-0 min-w-0">
        <header className="flex h-11 shrink-0 items-end bg-sidebar">
          {!showSidebar && (
            <div className="flex h-9 items-center pl-2">
              <SidebarTrigger aria-label={t("shortcuts.toggleSidebar")} />
            </div>
          )}
          <nav
            aria-label={t("tabs.label")}
            className="flex min-w-0 flex-1 items-end gap-2"
          >
            <ul className="flex min-w-0 items-end gap-1 pl-3">
              <li
                className={cn(
                  "relative flex h-9 max-w-56 min-w-0 flex-1 items-center rounded-t-xl pr-1",
                  activeTabShape,
                )}
              >
                <Button
                  type="button"
                  variant="ghost"
                  className="min-w-0 flex-1 justify-start hover:bg-transparent"
                >
                  <span className="truncate">{title}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("tabs.close").replace("{title}", title)}
                >
                  <XIcon />
                </Button>
              </li>
              {otherTabs.map((tab) => (
                <li
                  key={tab.id}
                  aria-hidden
                  className="flex h-9 max-w-56 min-w-0 flex-1 items-center gap-2 px-3 text-muted-foreground select-none"
                >
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {t(tab.title)}
                  </span>
                  <XIcon className="size-3 shrink-0" />
                </li>
              ))}
            </ul>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="mb-1"
              aria-label={t("tabs.open")}
            >
              <PlusIcon />
            </Button>
          </nav>
        </header>
        <div className="relative flex min-h-0 flex-1">
          {open ? (
            <div className="relative min-w-0 flex-1">{open.content}</div>
          ) : (
            <div className="min-w-0 flex-1 overflow-y-auto">
              <article className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-8 py-10">
                <Input
                  key={note.id}
                  aria-label={t("library.documentName")}
                  className="h-auto border-0 bg-transparent px-0 text-3xl/normal font-bold focus-visible:ring-0 md:text-3xl/normal"
                  defaultValue={t(note.title)}
                />
                <NoteEditor key={`${note.id}-body`} markdown={t(note.body)} />
              </article>
            </div>
          )}
          {backlinks && !compact && <BacklinksPanel />}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute top-2 right-11"
            aria-label={t("history.title")}
          >
            <HistoryIcon />
          </Button>
          <Toggle
            size="sm"
            className="absolute top-2 right-2"
            aria-label={t("backlinks.title")}
            pressed={backlinks}
            onPressedChange={setBacklinks}
          >
            <PanelRightIcon />
          </Toggle>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
