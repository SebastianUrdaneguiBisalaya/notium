import { create } from "zustand";

export interface DocumentRef {
  documentId: string;
  workspaceId: string;
}

/** A `null` entry is the empty "new tab". */
export type Tab = DocumentRef | null;

interface TabsState {
  tabs: Tab[];
  openDocument(document: DocumentRef): void;
  openBlank(): void;
  close(index: number): void;
}

export const useTabs = create<TabsState>((set) => ({
  tabs: [],
  openDocument: (document) =>
    set(({ tabs }) => {
      if (tabs.some((tab) => tab?.documentId === document.documentId)) return { tabs };
      // An empty tab is filled before another one is added.
      return tabs.includes(null)
        ? { tabs: tabs.map((tab) => tab ?? document) }
        : { tabs: [...tabs, document] };
    }),
  openBlank: () =>
    set(({ tabs }) => ({ tabs: tabs.includes(null) ? tabs : [...tabs, null] })),
  close: (index) =>
    set(({ tabs }) => ({ tabs: tabs.filter((_, position) => position !== index) })),
}));
