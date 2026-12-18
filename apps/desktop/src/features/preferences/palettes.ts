import type { MessageKey } from "@notium/i18n";

interface Palette {
  id: string;
  label: MessageKey;
  light: string | null;
  dark: string | null;
}

/** Each palette shares its tokens between the live interface and onboarding previews. */
export const palettes = [
  { id: "default", label: "palette.default", light: null, dark: null },
  { id: "mint", label: "palette.mint", light: "#cdf1e2", dark: "#91d5bb" },
  { id: "sky", label: "palette.sky", light: "#d5eafb", dark: "#a2cdec" },
  { id: "periwinkle", label: "palette.periwinkle", light: "#e0e7ff", dark: "#adbdf5" },
  { id: "lavender", label: "palette.lavender", light: "#ede2fa", dark: "#c9afe9" },
  { id: "lilac", label: "palette.lilac", light: "#f0dff4", dark: "#d6a9dc" },
  { id: "rose", label: "palette.rose", light: "#f8dce7", dark: "#e6a8be" },
  { id: "peach", label: "palette.peach", light: "#f9e1d2", dark: "#e9b29b" },
  { id: "apricot", label: "palette.apricot", light: "#fae6ce", dark: "#e4bb92" },
  { id: "butter", label: "palette.butter", light: "#faf0c9", dark: "#dbca82" },
  { id: "pistachio", label: "palette.pistachio", light: "#e8efcf", dark: "#bbc987" },
  { id: "aqua", label: "palette.aqua", light: "#d1eef0", dark: "#8dcbcf" },
  { id: "mist", label: "palette.mist", light: "#e0e8ef", dark: "#a8becd" },
  { id: "sand", label: "palette.sand", light: "#eee5d8", dark: "#cbb69a" },
] as const satisfies readonly Palette[];

export function getPalette(id: string): Palette {
  return palettes.find((palette) => palette.id === id) ?? palettes[0];
}
