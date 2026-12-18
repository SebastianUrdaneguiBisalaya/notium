import { Link } from "@tanstack/react-router";
import { formatHotkey } from "@usehotkeys/core";
import {
  CircleHelpIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
} from "lucide-react";
import { cloneElement, useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { Workspace_Serialize } from "@notium/ipc";
import { documentsQueryOptions, useQuery, workspacesQueryOptions } from "@notium/query";
import { Button } from "@notium/ui/components/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandList,
} from "@notium/ui/components/command";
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
  SidebarMenu,
} from "@notium/ui/components/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@notium/ui/components/tooltip";
import logo from "../../../../../../public/notium-logo.png";
import { appHotkeys } from "../../../lib/hotkeys";
import { libraryTransport } from "../../../lib/transport";
import { useLibraryUi } from "../../../stores/library-ui";
import { SettingsDialog } from "../../preferences/components/settings-dialog";
import { ShortcutsDialog } from "../../shortcuts/components/shortcuts-dialog";
import { useCreateDocument } from "../use-create-document";
import { DocumentMenuItem } from "./document-menu-item";
import { SidebarToggle } from "./sidebar-toggle";
import { WorkspaceDialog } from "./workspace-dialog";

interface IconActionProps {
  label: string;
  icon: "plus" | "edit" | "settings" | "help";
  onClick(): void;
  disabled?: boolean;
  tooltip?: boolean;
}

function IconAction({ label, icon, onClick, disabled, tooltip = true }: IconActionProps) {
  const Icon = {
    plus: PlusIcon,
    edit: PencilIcon,
    settings: SettingsIcon,
    help: CircleHelpIcon,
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
  if (!tooltip) return cloneElement(button, undefined, <Icon />);
  return (
    <Tooltip>
      <TooltipTrigger render={button}>
        <Icon />
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

function WorkspaceGroup({ workspace }: { workspace: Workspace_Serialize }) {
  const t = useTranslation();
  const documents = useQuery(documentsQueryOptions(libraryTransport, workspace.id));
  const create = useCreateDocument();
  const [editing, setEditing] = useState(false);

  return (
    <SidebarGroup className="px-0">
      <div className="group/workspace relative">
        <SidebarGroupLabel className="pr-16" title={workspace.name}>
          {workspace.name}
        </SidebarGroupLabel>
        {/* Shown on row hover, and on keyboard focus so they stay reachable. */}
        <div className="absolute top-0.5 right-0 flex gap-0.5 opacity-0 group-focus-within/workspace:opacity-100 group-hover/workspace:opacity-100">
          <IconAction
            label={t("library.editWorkspace")}
            tooltip={false}
            icon="edit"
            onClick={() => setEditing(true)}
          />
          <IconAction
            label={t("library.createDocument")}
            tooltip={false}
            icon="plus"
            onClick={() => create.createDocument(workspace.id)}
            disabled={create.isPending}
          />
        </div>
      </div>
      <SidebarGroupContent>
        <SidebarMenu>
          {documents.data?.map((document) => (
            <DocumentMenuItem key={document.id} document={document} />
          ))}
        </SidebarMenu>
        {documents.isPending && (
          <p className="px-2 py-1 text-xs text-muted-foreground">…</p>
        )}
        {documents.data?.length === 0 && (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {t("library.noDocuments")}
          </p>
        )}
      </SidebarGroupContent>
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
  const workspaces = useQuery(workspacesQueryOptions(libraryTransport));
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const settingsOpen = useLibraryUi((state) => state.settingsOpen);
  const setSettingsOpen = useLibraryUi((state) => state.setSettingsOpen);
  const shortcutsOpen = useLibraryUi((state) => state.shortcutsOpen);
  const setShortcutsOpen = useLibraryUi((state) => state.setShortcutsOpen);
  const searchOpen = useLibraryUi((state) => state.searchOpen);
  const setSearchOpen = useLibraryUi((state) => state.setSearchOpen);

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
              <img src={logo} alt="" className="size-8 rounded-lg" />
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
            onClick={() => setSettingsOpen(true)}
          />
          <IconAction
            label={t("shortcuts.title")}
            icon="help"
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
      <CommandDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        title={t("library.search")}
        description={t("library.searchPlaceholder")}
      >
        <Command>
          <CommandInput placeholder={t("library.searchPlaceholder")} />
          <CommandList>
            <CommandEmpty>{t("library.searchUnavailable")}</CommandEmpty>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
