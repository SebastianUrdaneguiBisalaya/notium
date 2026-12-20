import {
  ChevronRightIcon,
  CircleHelpIcon,
  FileTextIcon,
  FolderIcon,
  FolderOpenIcon,
  FrameIcon,
  PaperclipIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  Trash2Icon,
  WaypointsIcon,
} from "lucide-react";
import Image from "next/image";
import type { MessageKey } from "@notium/i18n";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import { Kbd } from "@notium/ui/components/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from "@notium/ui/components/sidebar";
import { notes } from "../notes";
import type { Note } from "../notes";

/** Other workspaces shown closed; they only fill the sidebar. */
const otherWorkspaces = [
  {
    name: "www.app.personal",
    folders: ["www.app.personalReading", "www.app.personalJournal"],
  },
  {
    name: "www.app.side",
    folders: ["www.app.sideCli", "www.app.sideWebsite"],
  },
] as const;

const footer = [
  { label: "library.settings", Icon: SettingsIcon },
  { label: "graph.title", Icon: WaypointsIcon },
  { label: "attachments.title", Icon: PaperclipIcon },
  { label: "trash.title", Icon: Trash2Icon },
  { label: "shortcuts.title", Icon: CircleHelpIcon },
] as const;

export function LibrarySidebar({
  note,
  canvas,
  onOpen,
  onOpenCanvas,
}: {
  note: Note | null;
  canvas?: { title: MessageKey; active: boolean } | undefined;
  onOpen(note: Note): void;
  onOpenCanvas(): void;
}) {
  const t = useTranslation();
  return (
    <Sidebar collapsible="none" className="border-r">
      <SidebarHeader className="px-4">
        <div className="flex items-center gap-2 py-1">
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <Image
              src="/notium-logo.png"
              width={32}
              height={32}
              alt=""
              className="size-8 rounded-lg invert"
            />
            <span className="truncate text-lg font-semibold lowercase">notium</span>
          </span>
          <SidebarTrigger aria-label={t("shortcuts.toggleSidebar")} />
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            className="min-w-0 flex-1 justify-start bg-muted hover:bg-muted"
          >
            <SearchIcon />
            <span>{t("library.search")}</span>
            <Kbd className="ml-auto">⌘K</Kbd>
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t("library.createWorkspace")}
          >
            <PlusIcon />
          </Button>
        </div>
      </SidebarHeader>
      <SidebarContent className="px-4">
        <SidebarGroup className="px-0">
          <SidebarGroupContent>
            <SidebarGroupLabel>{t("www.app.workspace")}</SidebarGroupLabel>
            <SidebarMenu className="gap-0.5">
              <SidebarMenuItem>
                <SidebarMenuButton style={{ paddingLeft: 8 }}>
                  <ChevronRightIcon className="rotate-90" />
                  <FolderOpenIcon />
                  <span>{t("www.app.folder")}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {notes.map((item) => (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    style={{ paddingLeft: 24 }}
                    isActive={item.id === note?.id}
                    onClick={() => onOpen(item)}
                  >
                    <FileTextIcon />
                    <span>{t(item.title)}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              <SidebarMenuItem>
                <SidebarMenuButton
                  style={{ paddingLeft: 24 }}
                  isActive={canvas?.active ?? false}
                  onClick={onOpenCanvas}
                >
                  <FrameIcon />
                  <span>{t(canvas?.title ?? "www.app.architecture")}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {otherWorkspaces.map((workspace) => (
          <SidebarGroup key={workspace.name} className="px-0">
            <SidebarGroupContent>
              <SidebarGroupLabel>{t(workspace.name)}</SidebarGroupLabel>
              <SidebarMenu className="gap-0.5">
                {workspace.folders.map((folder) => (
                  <SidebarMenuItem key={folder}>
                    <SidebarMenuButton style={{ paddingLeft: 8 }}>
                      <ChevronRightIcon />
                      <FolderIcon />
                      <span>{t(folder)}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="flex flex-row items-center gap-0.5 px-4">
        {footer.map(({ label, Icon }) => (
          <Button
            key={label}
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t(label)}
          >
            <Icon />
          </Button>
        ))}
      </SidebarFooter>
    </Sidebar>
  );
}
