import { commands } from "@notium/ipc";
import type { OnboardingTransport, PreferencesTransport } from "@notium/query";

/** Connects shared query operations to the desktop SDK without leaking Tauri into them. */
export const preferencesTransport: PreferencesTransport = {
  getPreferences: () => commands.getPreferences(),
  updatePreferences: (input) => commands.updatePreferences(input),
};

export const onboardingTransport: OnboardingTransport = {
  completeOnboarding: (input) => commands.completeOnboarding(input),
};
