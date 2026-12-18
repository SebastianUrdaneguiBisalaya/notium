import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type {
  QueryClient,
  UseMutationOptions,
  UseQueryOptions,
} from "@tanstack/react-query";
import type { MessageKey } from "@notium/i18n";
import type { PreferencesInput_Deserialize, Preferences_Serialize } from "@notium/ipc";

/** A platform supplies these operations, using IPC on desktop or another transport on web. */
export interface PreferencesTransport {
  getPreferences(): Promise<Preferences_Serialize>;
  updatePreferences(input: PreferencesInput_Deserialize): Promise<Preferences_Serialize>;
}

/** A platform commits setup and its preferences together. */
export interface OnboardingTransport {
  completeOnboarding(input: PreferencesInput_Deserialize): Promise<Preferences_Serialize>;
}

export const preferencesKey = ["preferences"] as const;

export function completeOnboardingOptions(
  transport: OnboardingTransport,
  client: QueryClient,
): UseMutationOptions<Preferences_Serialize, unknown, PreferencesInput_Deserialize> {
  return mutationOptions({
    mutationKey: ["preferences", "complete-onboarding"],
    mutationFn: (input: PreferencesInput_Deserialize) =>
      transport.completeOnboarding(input),
    onSuccess: (preferences) => {
      client.setQueryData(preferencesKey, preferences);
    },
  });
}

/** Reads preferences through an injected transport and the shared error handler. */
export function preferencesQueryOptions(
  transport: PreferencesTransport,
): UseQueryOptions<
  Preferences_Serialize,
  unknown,
  Preferences_Serialize,
  typeof preferencesKey
> {
  return queryOptions({
    queryKey: preferencesKey,
    queryFn: () => transport.getPreferences(),
  });
}

/** Reuses the saved record instead of immediately reading it again. */
export function preferencesMutationOptions(
  transport: PreferencesTransport,
  client: QueryClient,
  successMessage?: MessageKey,
): UseMutationOptions<Preferences_Serialize, unknown, PreferencesInput_Deserialize> {
  return mutationOptions({
    mutationKey: ["preferences", "update"],
    mutationFn: (input: PreferencesInput_Deserialize) =>
      transport.updatePreferences(input),
    meta: { successMessage },
    onSuccess: (preferences) => {
      client.setQueryData(preferencesKey, preferences);
    },
  });
}
