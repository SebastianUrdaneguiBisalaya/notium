import type { Range } from "@tiptap/core";
import { createStore } from "zustand/vanilla";
import type { StoreApi } from "zustand/vanilla";
import type { SlashCommand } from "./commands";

export type FormulaKind = "inline" | "block";

export interface Formula {
  kind: FormulaKind;
  latex: string;
  /** Position of the formula being edited; a new one has none. */
  pos?: number;
}

export interface SlashMenuState {
  range: Range;
  rect: { left: number; top: number; width: number; height: number };
  commands: SlashCommand[];
  selected: string;
}

export interface SlashState {
  menu: SlashMenuState | null;
  formula: Formula | null;
}

export type SlashStore = StoreApi<SlashState>;

/** One per editor: the ProseMirror plugin writes it and React renders it. */
export const createSlashStore = (): SlashStore =>
  createStore<SlashState>(() => ({ menu: null, formula: null }));
