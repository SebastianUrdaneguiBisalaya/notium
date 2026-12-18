import type { Locale } from "@notium/i18n";
import type { Preferences } from "@notium/ipc";
import { createAppQueryClient, preferencesKey } from "@notium/query";
import { toast } from "@notium/ui/components/toast";
import { currentSystemLocale, resolveLocale } from "../features/preferences/system";

function notificationLanguage(): Locale {
  return resolveLocale(
    queryClient.getQueryData<Preferences>(preferencesKey)?.language,
    currentSystemLocale(),
  );
}

/** One cache and one toast manager for the lifetime of the desktop app. */
export const queryClient = createAppQueryClient({
  language: notificationLanguage,
  notify: (notification) => {
    toast.add(notification);
  },
});
