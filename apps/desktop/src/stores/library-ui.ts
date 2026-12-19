import { create } from "zustand";

interface LibraryUiState {
  sidebarOpen: boolean;
  searchOpen: boolean;
  searchQuery: string;
  graphWorkspaceId: string | null;
  graphTags: boolean;
  graphFiles: boolean;
  setGraphTags(shown: boolean): void;
  setGraphFiles(shown: boolean): void;
  setGraphWorkspaceId(workspaceId: string): void;
  settingsOpen: boolean;
  /** The user closed the announcement of a new version. */
  updateDismissed: boolean;
  setUpdateDismissed(dismissed: boolean): void;
  shortcutsOpen: boolean;
  backlinksOpen: boolean;
  setSidebarOpen(open: boolean): void;
  setSearchOpen(open: boolean): void;
  setSearchQuery(query: string): void;
  setSettingsOpen(open: boolean): void;
  setShortcutsOpen(open: boolean): void;
  setBacklinksOpen(open: boolean): void;
}

export const useLibraryUi = create<LibraryUiState>((set) => ({
  sidebarOpen: true,
  searchOpen: false,
  searchQuery: "",
  graphWorkspaceId: null,
  graphTags: true,
  graphFiles: true,
  setGraphTags: (graphTags) => set({ graphTags }),
  setGraphFiles: (graphFiles) => set({ graphFiles }),
  setGraphWorkspaceId: (graphWorkspaceId) => set({ graphWorkspaceId }),
  settingsOpen: false,
  updateDismissed: false,
  setUpdateDismissed: (updateDismissed) => set({ updateDismissed }),
  shortcutsOpen: false,
  backlinksOpen: false,
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  // Closing forgets the query, so the dialog opens empty next time.
  setSearchOpen: (searchOpen) =>
    set(searchOpen ? { searchOpen } : { searchOpen, searchQuery: "" }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setBacklinksOpen: (backlinksOpen) => set({ backlinksOpen }),
}));
