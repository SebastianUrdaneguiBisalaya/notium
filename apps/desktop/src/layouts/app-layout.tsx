import { Outlet } from "@tanstack/react-router";
import { useHotkeys } from "@usehotkeys/react";
import { cn } from "cn";
import { useTranslation } from "@notium/i18n/react";
import { SidebarInset, SidebarProvider } from "@notium/ui/components/sidebar";
import { LibrarySidebar } from "../features/library/components/library-sidebar";
import { SidebarToggle } from "../features/library/components/sidebar-toggle";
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
        <header
          className={cn("flex h-12 items-center border-b px-4", open && "md:hidden")}
        >
          <SidebarToggle />
        </header>
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  );
}
