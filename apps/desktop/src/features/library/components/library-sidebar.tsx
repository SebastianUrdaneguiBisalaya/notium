import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { formatHotkey } from "@usehotkeys/core";
import { useHotkeys } from "@usehotkeys/react";
import {
  CircleHelpIcon,
  FileOutputIcon,
  FolderPlusIcon,
  FrameIcon,
  PaperclipIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  Trash2Icon,
  WaypointsIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { Workspace_Serialize } from "@notium/ipc";
import { useQuery, workspacesQueryOptions } from "@notium/query";
import { Button } from "@notium/ui/components/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@notium/ui/components/context-menu";
import { Empty, EmptyDescription } from "@notium/ui/components/empty";
import { Kbd } from "@notium/ui/components/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
} from "@notium/ui/components/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@notium/ui/components/tooltip";
import logo from "../../../../../../public/notium-logo.png";
import { appHotkeys } from "../../../lib/hotkeys";
import { libraryTransport } from "../../../lib/transport";
import { useLibraryUi } from "../../../stores/library-ui";
import { FolderDialog } from "../../folders/components/folder-dialog";
import { WorkspaceTree } from "../../folders/components/workspace-tree";
import { SettingsDialog } from "../../preferences/components/settings-dialog";
import { SearchDialog } from "../../search/components/search-dialog";
import { ShortcutsDialog } from "../../shortcuts/components/shortcuts-dialog";
import { tabPath } from "../../tabs/route";
import { useTabs } from "../../tabs/store";
import { ImportMenuItems } from "../../transfer/import-menu-items";
import { useTransfer } from "../../transfer/use-transfer";
import { useCreateCanvas, useCreateDocument } from "../use-create-document";
import { DeleteWorkspaceDialog } from "./delete-workspace-dialog";
import { SidebarToggle } from "./sidebar-toggle";
import { WorkspaceDialog } from "./workspace-dialog";

interface IconActionProps {
  label: string;
  icon:
    | "plus"
    | "edit"
    | "settings"
    | "help"
    | "trash"
    | "folder"
    | "canvas"
    | "graph"
    | "files";
  onClick(): void;
  disabled?: boolean;
  /** Where the tooltip shows. */
  side?: "top" | "right" | "bottom";
}

function IconAction({ label, icon, onClick, disabled, side = "right" }: IconActionProps) {
  const Icon = {
    plus: PlusIcon,
    edit: PencilIcon,
    settings: SettingsIcon,
    help: CircleHelpIcon,
    trash: Trash2Icon,
    folder: FolderPlusIcon,
    canvas: FrameIcon,
    graph: WaypointsIcon,
    files: PaperclipIcon,
  }[icon];
  const button = (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    />
  );
  return (
    <Tooltip>
      <TooltipTrigger render={button}>
        <Icon />
      </TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}

function WorkspaceGroup({ workspace }: { workspace: Workspace_Serialize }) {
  const t = useTranslation();
  const create = useCreateDocument();
  const canvas = useCreateCanvas();
  const transfer = useTransfer(workspace.id);
  const [editing, setEditing] = useState(false);
  const [addingFolder, setAddingFolder] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    <SidebarGroup className="px-0">
      <SidebarGroupContent>
        <WorkspaceTree
          workspaceId={workspace.id}
          header={
            <ContextMenu>
              <ContextMenuTrigger render={<div className="group/workspace relative" />}>
                <SidebarGroupLabel className="pr-32" title={workspace.name}>
                  {workspace.name}
                </SidebarGroupLabel>
                {/* Shown on row hover, and on keyboard focus so they stay reachable. */}
                <div className="absolute top-0.5 right-0 flex gap-0.5 opacity-0 group-focus-within/workspace:opacity-100 group-hover/workspace:opacity-100">
                  <IconAction
                    label={t("library.editWorkspace")}
                    side="bottom"
                    icon="edit"
                    onClick={() => setEditing(true)}
                  />
                  <IconAction
                    label={t("folders.new")}
                    side="bottom"
                    icon="folder"
                    onClick={() => setAddingFolder(true)}
                  />
                  <IconAction
                    label={t("canvas.new")}
                    side="bottom"
                    icon="canvas"
                    onClick={() => canvas.createCanvas(workspace.id)}
                    disabled={canvas.isPending}
                  />
                  <IconAction
                    label={t("library.createDocument")}
                    side="bottom"
                    icon="plus"
                    onClick={() => create.createDocument(workspace.id)}
                    disabled={create.isPending}
                  />
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ImportMenuItems folderId={null} onImport={transfer.importFrom} />
                <ContextMenuItem
                  disabled={transfer.isPending}
                  onClick={() => transfer.exportTo({ kind: "workspace" })}
                >
                  <FileOutputIcon />
                  {t("transfer.exportWorkspace")}
                </ContextMenuItem>
                <ContextMenuItem variant="destructive" onClick={() => setDeleting(true)}>
                  <Trash2Icon />
                  {t("library.deleteWorkspace")}
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          }
        />
      </SidebarGroupContent>
      {deleting && (
        <DeleteWorkspaceDialog workspace={workspace} onClose={() => setDeleting(false)} />
      )}
      {addingFolder && (
        <FolderDialog workspaceId={workspace.id} onClose={() => setAddingFolder(false)} />
      )}
      {editing && (
        <WorkspaceDialog
          key={workspace.id}
          workspace={workspace}
          open={editing}
          onOpenChange={setEditing}
        />
      )}
    </SidebarGroup>
  );
}

export function LibrarySidebar() {
  const t = useTranslation();
  const navigate = useNavigate();
  const workspaces = useQuery(workspacesQueryOptions(libraryTransport));
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const settingsOpen = useLibraryUi((state) => state.settingsOpen);
  const setSettingsOpen = useLibraryUi((state) => state.setSettingsOpen);
  const shortcutsOpen = useLibraryUi((state) => state.shortcutsOpen);
  const setShortcutsOpen = useLibraryUi((state) => state.setShortcutsOpen);
  const setSearchOpen = useLibraryUi((state) => state.setSearchOpen);
  const create = useCreateDocument();
  const canvas = useCreateCanvas();
  const [folderWorkspace, setFolderWorkspace] = useState<string | null>(null);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const openTab = useTabs((state) =>
    state.tabs.find((tab) => tab && pathname === tabPath(tab)),
  );
  // Shortcuts act on the workspace of the note on screen, or else the first one.
  const target = openTab?.workspaceId ?? workspaces.data?.[0]?.id;

  useHotkeys(
    appHotkeys.newDocument,
    () => {
      if (target) create.createDocument(target);
    },
    { label: t("shortcuts.newDocument") },
  );
  useHotkeys(
    appHotkeys.newCanvas,
    () => {
      if (target) canvas.createCanvas(target);
    },
    { label: t("shortcuts.newCanvas") },
  );
  const chooseGraph = useLibraryUi((state) => state.setGraphWorkspaceId);

  function openGraph(): void {
    // Starts on the workspace of what is on screen.
    if (openTab?.workspaceId) chooseGraph(openTab.workspaceId);
    void navigate({ to: "/graph" });
  }

  useHotkeys(appHotkeys.openGraph, openGraph, { label: t("shortcuts.openGraph") });
  useHotkeys(appHotkeys.newFolder, () => setFolderWorkspace(target ?? null), {
    label: t("shortcuts.newFolder"),
  });

  return (
    <>
      <Sidebar collapsible="offcanvas">
        <SidebarHeader className="px-4">
          <div className="flex items-center gap-2 py-1">
            <Link
              to="/"
              aria-label="Notium"
              className="flex min-w-0 flex-1 items-center gap-2"
            >
              <img src={logo} alt="" className="size-8 rounded-lg invert dark:invert-0" />
              <span className="truncate text-lg font-semibold lowercase">notium</span>
            </Link>
            <SidebarToggle className="hidden md:inline-flex" />
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              className="min-w-0 flex-1 justify-start bg-muted hover:bg-muted dark:bg-muted/50 dark:hover:bg-muted/50"
              onClick={() => setSearchOpen(true)}
              aria-label={t("library.search")}
            >
              <SearchIcon />
              <span>{t("library.search")}</span>
              <Kbd className="ml-auto">{formatHotkey(appHotkeys.openSearch)}</Kbd>
            </Button>
            <IconAction
              label={t("library.createWorkspace")}
              icon="plus"
              onClick={() => setCreatingWorkspace(true)}
            />
          </div>
        </SidebarHeader>
        <SidebarContent className="px-4">
          {workspaces.data?.map((workspace) => (
            <WorkspaceGroup key={workspace.id} workspace={workspace} />
          ))}
          {workspaces.data?.length === 0 && (
            <Empty className="p-3">
              <EmptyDescription>{t("library.noWorkspaces")}</EmptyDescription>
            </Empty>
          )}
        </SidebarContent>
        <SidebarFooter className="flex flex-row items-center gap-0.5 px-4">
          <IconAction
            label={t("library.settings")}
            icon="settings"
            side="top"
            onClick={() => setSettingsOpen(true)}
          />
          <IconAction
            label={t("graph.title")}
            icon="graph"
            side="top"
            onClick={openGraph}
          />
          <IconAction
            label={t("attachments.title")}
            icon="files"
            side="top"
            onClick={() => void navigate({ to: "/attachments" })}
          />
          <IconAction
            label={t("trash.title")}
            icon="trash"
            side="top"
            onClick={() => void navigate({ to: "/trash" })}
          />
          <IconAction
            label={t("shortcuts.title")}
            icon="help"
            side="top"
            onClick={() => setShortcutsOpen(true)}
          />
        </SidebarFooter>
      </Sidebar>
      {creatingWorkspace && (
        <WorkspaceDialog open={creatingWorkspace} onOpenChange={setCreatingWorkspace} />
      )}
      {settingsOpen && (
        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      )}
      {shortcutsOpen && (
        <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      )}
      <SearchDialog />
      {folderWorkspace && (
        <FolderDialog
          workspaceId={folderWorkspace}
          onClose={() => setFolderWorkspace(null)}
        />
      )}
    </>
  );
}
