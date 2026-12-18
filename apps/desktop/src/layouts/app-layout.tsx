import { Outlet } from "@tanstack/react-router";
import { useHotkeys } from "@usehotkeys/react";
import { cn } from "cn";
import { useTranslation } from "@notium/i18n/react";
import { SidebarInset, SidebarProvider } from "@notium/ui/components/sidebar";
import { LibrarySidebar } from "../features/library/components/library-sidebar";
import { SidebarToggle } from "../features/library/components/sidebar-toggle";
import { TabBar } from "../features/tabs/components/tab-bar";
import { appHotkeys } from "../lib/hotkeys";
import { useLibraryUi } from "../stores/library-ui";

export function AppLayout() {
  const t = useTranslation();
  const open = useLibraryUi((state) => state.sidebarOpen);
  const setOpen = useLibraryUi((state) => state.setSidebarOpen);
  const setSearchOpen = useLibraryUi((state) => state.setSearchOpen);
  const setSettingsOpen = useLibraryUi((state) => state.setSettingsOpen);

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
        <header className="flex h-11 shrink-0 items-end bg-muted">
          <div className={cn("flex h-9 items-center pl-2", open && "md:hidden")}>
            <SidebarToggle />
          </div>
          <TabBar />
        </header>
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  );
}
