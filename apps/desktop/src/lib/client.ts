import { systemLocale } from "@notium/i18n";
import type { Locale } from "@notium/i18n";
import type { Preferences } from "@notium/ipc";
import { createAppQueryClient, preferencesKey } from "@notium/query";
import { toast } from "@notium/ui/components/toast";

function notificationLanguage(): Locale {
  return (
    queryClient.getQueryData<Preferences>(preferencesKey)?.language ??
    systemLocale(navigator.languages)
  );
}

/** One cache and one toast manager for the lifetime of the desktop app. */
export const queryClient = createAppQueryClient({
  language: notificationLanguage,
  notify: (notification) => {
    toast.add(notification);
  },
});
