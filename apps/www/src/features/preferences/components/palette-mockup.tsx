import { cn } from "cn";
import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import { Card } from "@notium/ui/components/card";
import { MockupFrame } from "../../../components/mockup-frame";
import { palettes } from "../palettes";
import { InterfacePreview } from "./interface-preview";
import "../palette.css";

/** The color palette picker of the app's appearance settings. */
export function PaletteMockup() {
  const t = useTranslation();
  const [selected, setSelected] = useState<string>("mint");
  const [appearance, setAppearance] = useState<"light" | "dark">("light");
  return (
    <MockupFrame className="h-80 overflow-y-auto p-4">
      <p className="mb-3 text-sm font-medium">{t("settings.palette")}</p>
      <div className="mb-3 flex gap-2">
        {(["light", "dark"] as const).map((mode) => (
          <Button
            key={mode}
            type="button"
            size="sm"
            variant={appearance === mode ? "default" : "outline"}
            aria-pressed={appearance === mode}
            onClick={() => setAppearance(mode)}
          >
            {t(`onboarding.${mode}`)}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 p-0.5">
        {palettes.map((palette) => (
          <Card key={palette.id} size="sm" className="py-0">
            <Button
              type="button"
              variant="ghost"
              aria-pressed={selected === palette.id}
              onClick={() => setSelected(palette.id)}
              className={cn(
                "h-auto w-full flex-col items-stretch gap-3 rounded-xl p-3 text-left whitespace-normal",
                selected === palette.id && "ring-2 ring-primary",
              )}
            >
              <span>{t(palette.label)}</span>
              <InterfacePreview
                appearance={appearance}
                color={palette[appearance]}
                className="w-full"
              />
            </Button>
          </Card>
        ))}
      </div>
    </MockupFrame>
  );
}
