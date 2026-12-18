import { create } from "zustand";

/** The text card being written in. */
export const useCanvasEditing = create<{
  cardId: string | null;
  edit(cardId: string | null): void;
}>((set) => ({ cardId: null, edit: (cardId) => set({ cardId }) }));
