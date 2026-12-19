import { useTranslation } from "@notium/i18n/react";
import { MockupFrame } from "../../../components/mockup-frame";
import { BacklinksPanel } from "./backlinks-panel";

export function BacklinksMockup() {
  const t = useTranslation();
  const parts = t("www.mock.links.body").split(/(\[\[[^\]]+\]\])/);
  return (
    <MockupFrame className="flex min-h-[34rem] grow flex-col">
      <p className="border-b p-4 leading-7">
        {parts.map((part) =>
          part.startsWith("[[") ? (
            <span key={part} className="text-primary underline">
              {part}
            </span>
          ) : (
            part
          ),
        )}
      </p>
      <BacklinksPanel className="min-h-0 w-full flex-1 border-l-0 pt-3" />
    </MockupFrame>
  );
}
