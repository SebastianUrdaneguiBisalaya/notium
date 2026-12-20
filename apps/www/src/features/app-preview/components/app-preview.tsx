import { useTranslation } from "@notium/i18n/react";
import { WindowFrame } from "../../../components/window-frame";
import { AppWindow } from "./app-window";
import { ScaledScreen } from "./scaled-screen";

export function AppPreview() {
  const t = useTranslation();
  return (
    <section aria-label={t("www.app.label")} className="pt-10">
      <WindowFrame>
        <ScaledScreen>{(compact) => <AppWindow compact={compact} />}</ScaledScreen>
      </WindowFrame>
    </section>
  );
}
