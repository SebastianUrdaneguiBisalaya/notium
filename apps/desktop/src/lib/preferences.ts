import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { QueryClient, UseMutationOptions } from "@tanstack/react-query";
import { commands } from "@notium/ipc";
import type { PreferencesInput_Deserialize, Preferences_Serialize } from "@notium/ipc";
import type { NotificationMessage } from "./ipc-errors";

export const preferencesKey = ["preferences"] as const;

/** IPC reads are observed by the shared cache's error handler. */
export const preferencesQueryOptions = queryOptions({
  queryKey: preferencesKey,
  queryFn: () => commands.getPreferences(),
});

/** Reuses the saved record instead of immediately reading it again. */
export function preferencesMutationOptions(
  client: QueryClient,
  successMessage?: NotificationMessage,
): UseMutationOptions<Preferences_Serialize, unknown, PreferencesInput_Deserialize> {
  return mutationOptions({
    mutationKey: ["preferences", "update"],
    mutationFn: (input: PreferencesInput_Deserialize) =>
      commands.updatePreferences(input),
    meta: { successMessage },
    onSuccess: (preferences) => {
      client.setQueryData(preferencesKey, preferences);
    },
  });
}
