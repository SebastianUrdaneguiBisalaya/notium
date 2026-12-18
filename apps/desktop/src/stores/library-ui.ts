import { create } from "zustand";

interface LibraryUiState {
  sidebarOpen: boolean;
  searchOpen: boolean;
  settingsOpen: boolean;
  shortcutsOpen: boolean;
  backlinksOpen: boolean;
  setSidebarOpen(open: boolean): void;
  setSearchOpen(open: boolean): void;
  setSettingsOpen(open: boolean): void;
  setShortcutsOpen(open: boolean): void;
  setBacklinksOpen(open: boolean): void;
}

export const useLibraryUi = create<LibraryUiState>((set) => ({
  sidebarOpen: true,
  searchOpen: false,
  settingsOpen: false,
  shortcutsOpen: false,
  backlinksOpen: false,
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setBacklinksOpen: (backlinksOpen) => set({ backlinksOpen }),
}));
