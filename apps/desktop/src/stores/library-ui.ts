import { create } from "zustand";

interface LibraryUiState {
  sidebarOpen: boolean;
  searchOpen: boolean;
  settingsOpen: boolean;
  shortcutsOpen: boolean;
  setSidebarOpen(open: boolean): void;
  setSearchOpen(open: boolean): void;
  setSettingsOpen(open: boolean): void;
  setShortcutsOpen(open: boolean): void;
}

export const useLibraryUi = create<LibraryUiState>((set) => ({
  sidebarOpen: true,
  searchOpen: false,
  settingsOpen: false,
  shortcutsOpen: false,
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
}));
