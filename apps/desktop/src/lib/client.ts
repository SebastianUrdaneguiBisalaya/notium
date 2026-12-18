import type { Language, Preferences } from "@notium/ipc";
import { toast } from "@notium/ui/components/toast";
import { systemLanguage } from "./ipc-errors";
import { preferencesKey } from "./preferences";
import { createAppQueryClient } from "./query-client";

function notificationLanguage(): Language {
  return (
    queryClient.getQueryData<Preferences>(preferencesKey)?.language ??
    systemLanguage(navigator.languages)
  );
}

/** One cache and one toast manager for the lifetime of the desktop app. */
export const queryClient = createAppQueryClient({
  language: notificationLanguage,
  notify: (notification) => {
    toast.add(notification);
  },
});
