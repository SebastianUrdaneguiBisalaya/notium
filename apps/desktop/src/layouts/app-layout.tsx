import { Outlet } from "@tanstack/react-router";
import { useHotkeys } from "@usehotkeys/react";
import { cn } from "cn";
import { useTranslation } from "@notium/i18n/react";
import { useQuery, workspacesQueryOptions } from "@notium/query";
import { SidebarInset, SidebarProvider } from "@notium/ui/components/sidebar";
import { LibrarySidebar } from "../features/library/components/library-sidebar";
import { NoWorkspace } from "../features/library/components/no-workspace";
import { SidebarToggle } from "../features/library/components/sidebar-toggle";
import { TabBar } from "../features/tabs/components/tab-bar";
import { useTabs } from "../features/tabs/store";
import { UpdateDialog } from "../features/updates/update-dialog";
import { appHotkeys } from "../lib/hotkeys";
import { libraryTransport } from "../lib/transport";
import { useLibraryUi } from "../stores/library-ui";

export function AppLayout() {
  const t = useTranslation();
  const open = useLibraryUi((state) => state.sidebarOpen);
  const setOpen = useLibraryUi((state) => state.setSidebarOpen);
  const setSearchOpen = useLibraryUi((state) => state.setSearchOpen);
  const setSettingsOpen = useLibraryUi((state) => state.setSettingsOpen);
  const workspaces = useQuery(workspacesQueryOptions(libraryTransport));
  const hasTabs = useTabs((state) => state.tabs.length > 0);

  useHotkeys(
    appHotkeys.toggleSidebar,
    (event) => {
      event.stopPropagation();
      setOpen(!open);
    },
    { label: t("shortcuts.toggleSidebar") },
  );
  useHotkeys(appHotkeys.openSearch, () => setSearchOpen(true), {
    label: t("shortcuts.openSearch"),
  });
  useHotkeys(appHotkeys.openSettings, () => setSettingsOpen(true), {
    label: t("shortcuts.openSettings"),
  });

  return (
    <SidebarProvider open={open} onOpenChange={setOpen}>
      <LibrarySidebar />
      <SidebarInset>
        {/* Without tabs the header only holds the toggle of a closed sidebar. */}
        <header
          className={cn(
            "flex h-11 shrink-0 items-end",
            hasTabs ? "bg-sidebar" : open && "md:hidden",
          )}
        >
          <div className={cn("flex h-9 items-center pl-2", open && "md:hidden")}>
            <SidebarToggle />
          </div>
          {hasTabs && <TabBar />}
        </header>
        {workspaces.data?.length === 0 ? <NoWorkspace /> : <Outlet />}
      </SidebarInset>
      <UpdateDialog />
    </SidebarProvider>
  );
}
