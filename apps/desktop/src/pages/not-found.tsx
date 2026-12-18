import { useTranslation } from "@notium/i18n/react";
import { StatusPage } from "../components/status-page";

export function NotFoundPage() {
  const t = useTranslation();
  return (
    <StatusPage
      label={t("status.notFound.label")}
      description={t("status.notFound.description")}
    />
  );
}
