import { useSyncExternalStore } from "react";
import { systemLocale } from "@notium/i18n";
import type { Locale } from "@notium/i18n";

const darkQuery = "(prefers-color-scheme: dark)";
export type Appearance = "light" | "dark";

function subscribeLanguage(callback: () => void): () => void {
  window.addEventListener("languagechange", callback);
  return () => window.removeEventListener("languagechange", callback);
}

export function currentSystemLocale(): Locale {
  return systemLocale(navigator.languages);
}

export function resolveLocale(
  language: Locale | "system" | undefined,
  fallback: Locale,
): Locale {
  return language === undefined || language === "system" ? fallback : language;
}

export function useSystemLocale(): Locale {
  return useSyncExternalStore(subscribeLanguage, currentSystemLocale);
}

function subscribeAppearance(callback: () => void): () => void {
  const media = window.matchMedia?.(darkQuery);
  media?.addEventListener("change", callback);
  return () => media?.removeEventListener("change", callback);
}

function currentSystemAppearance(): Appearance {
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function useSystemAppearance(): Appearance {
  return useSyncExternalStore(subscribeAppearance, currentSystemAppearance);
}

export function currentSystemTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Lima";
}
