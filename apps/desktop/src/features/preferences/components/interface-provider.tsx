import { useEffect } from "react";
import type { ReactNode } from "react";
import { systemLocale } from "@notium/i18n";
import { I18nProvider } from "@notium/i18n/react";
import { useQuery } from "@notium/query";
import { preferencesQuery } from "../queries";

interface InterfaceProviderProps {
  children: ReactNode;
}

/** Resolves desktop preferences while leaving the shared provider independent of storage. */
export function InterfaceProvider({ children }: InterfaceProviderProps) {
  const { data } = useQuery(preferencesQuery);
  const locale = data?.language ?? systemLocale(navigator.languages);

  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = locale;
    return () => {
      document.documentElement.lang = previous;
    };
  }, [locale]);

  return <I18nProvider locale={locale}>{children}</I18nProvider>;
}
