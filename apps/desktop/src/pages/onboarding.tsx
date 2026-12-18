import { useTranslation } from "@notium/i18n/react";

export function OnboardingPage() {
  const t = useTranslation();
  return <h1 className="text-2xl font-semibold">{t("onboarding.welcome")}</h1>;
}
