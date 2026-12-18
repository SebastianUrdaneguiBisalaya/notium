import { createContext, useCallback, useContext } from "react";
import type { ReactNode } from "react";
import { translate } from "./index";
import type { Locale, MessageKey } from "./index";

const LocaleContext = createContext<Locale>("en");

interface I18nProviderProps {
  locale: Locale;
  children: ReactNode;
}

/** Supplies a resolved locale without depending on an app's preference storage. */
export function I18nProvider({ locale, children }: I18nProviderProps) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** Returns a typed translation function that follows the current locale. */
export function useTranslation(): (key: MessageKey) => string {
  const locale = useLocale();
  return useCallback((key: MessageKey) => translate(locale, key), [locale]);
}
