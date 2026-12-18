import { getRouteApi } from "@tanstack/react-router";
import { OnboardingForm } from "../features/onboarding/onboarding-form";

const route = getRouteApi("/onboarding");

export function OnboardingPage() {
  const { saved } = route.useRouteContext();
  return <OnboardingForm saved={saved} />;
}
