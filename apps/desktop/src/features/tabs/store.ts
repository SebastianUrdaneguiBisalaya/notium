import { create } from "zustand";

export interface DocumentRef {
  /** Set when the tab holds a canvas or the graph instead of a note. */
  kind?: "canvas" | "graph";
  /** The ID of the note or canvas. */
  documentId: string;
  workspaceId: string;
}

/** A `null` entry is the empty "new tab". */
export type Tab = DocumentRef | null;

interface TabsState {
  tabs: Tab[];
  openDocument(document: DocumentRef): void;
  openBlank(): void;
  close(documentId: string | null): void;
}

/** The graph has one tab, whichever workspace it shows. */
export const graphTab: DocumentRef = {
  kind: "graph",
  documentId: "graph",
  workspaceId: "",
};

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
  close: (documentId) =>
    set(({ tabs }) => ({
      tabs: tabs.filter((tab) => (tab?.documentId ?? null) !== documentId),
    })),
}));
