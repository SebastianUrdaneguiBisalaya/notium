import { useEffect } from "react";
import type { ReactNode } from "react";
import { I18nProvider } from "@notium/i18n/react";
import { useQuery } from "@notium/query";
import { getPalette } from "../palettes";
import { preferencesQuery } from "../queries";
import { resolveLocale, useSystemAppearance, useSystemLocale } from "../system";

interface InterfaceProviderProps {
  children: ReactNode;
}

/** Resolves desktop preferences while leaving the shared provider independent of storage. */
export function InterfaceProvider({ children }: InterfaceProviderProps) {
  const { data } = useQuery(preferencesQuery);
  const locale = resolveLocale(data?.language, useSystemLocale());
  const systemAppearance = useSystemAppearance();
  const appearance =
    !data || data.themeMode === "system" ? systemAppearance : data.themeMode;
  const color = getPalette(data?.palette ?? "default")[appearance];

  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = locale;
    return () => {
      document.documentElement.lang = previous;
    };
  }, [locale]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", appearance === "dark");
    if (color !== null) {
      root.classList.add("interface-palette");
      root.style.setProperty("--palette-color", color);
    }
    root.style.colorScheme = appearance;
    return () => {
      root.classList.remove("dark", "interface-palette");
      root.style.removeProperty("--palette-color");
      root.style.removeProperty("color-scheme");
    };
  }, [appearance, color]);

  return <I18nProvider locale={locale}>{children}</I18nProvider>;
}
