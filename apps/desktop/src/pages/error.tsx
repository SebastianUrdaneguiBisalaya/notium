import { useTranslation } from "@notium/i18n/react";
import { StatusPage } from "../components/status-page";

export function ErrorPage() {
  const t = useTranslation();
  return (
    <StatusPage
      label={t("status.error.label")}
      description={t("status.error.description")}
    />
  );
}
