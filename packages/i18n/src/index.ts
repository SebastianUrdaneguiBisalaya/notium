import { en } from "./dictionaries/en";
import type { Dictionary, MessageKey } from "./dictionaries/en";
import { es } from "./dictionaries/es";

export type Locale = "en" | "es";
export type { Dictionary, MessageKey } from "./dictionaries/en";

const dictionaries: Record<Locale, Dictionary> = { en, es };

/** Looks up a message using keys shared by all supported dictionaries. */
export function translate(locale: Locale, key: MessageKey): string {
  return dictionaries[locale][key];
}

/** Resolves the first supported preferred language, falling back to English. */
export function systemLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const base = language.toLowerCase().split("-")[0];
    if (base === "en" || base === "es") return base;
  }
  return "en";
}
