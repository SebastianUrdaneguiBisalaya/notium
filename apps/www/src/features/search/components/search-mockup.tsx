import { FileTextIcon, FrameIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@notium/ui/components/command";
import { MockupFrame } from "../../../components/mockup-frame";
import { useQuietSelection } from "../../../lib/use-quiet-selection";

const results = [
  { title: "www.mock.search.result1", Icon: FileTextIcon },
  { title: "www.mock.search.result2", Icon: FileTextIcon },
  { title: "www.mock.search.result3", Icon: FrameIcon },
] as const;

const normalize = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** The app's search dialog, answering from a few sample titles. */
export function SearchMockup() {
  const t = useTranslation();
  const [query, setQuery] = useState("cafe");
  const { untouched, props } = useQuietSelection();
  const wanted = normalize(query.trim());
  // Stands in for the database, which also searches what notes contain.
  const shown = results.filter(
    ({ title }) => wanted === "cafe" || normalize(t(title)).includes(wanted),
  );

  return (
    <MockupFrame className="flex min-h-64 grow flex-col">
      <Command {...props} shouldFilter={false} className="flex-1">
        <CommandInput
          aria-label={t("library.search")}
          placeholder={t("library.searchPlaceholder")}
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          {wanted !== "" && shown.length === 0 && (
            <CommandEmpty>{t("library.searchNoResults")}</CommandEmpty>
          )}
          {wanted !== "" && shown.length > 0 && (
            <CommandGroup heading={t("www.app.workspace")}>
              {shown.map(({ title, Icon }, index) => (
                <CommandItem
                  key={title}
                  value={title}
                  className={untouched && index === 0 ? "bg-muted" : undefined}
                >
                  <Icon />
                  <span className="truncate">{t(title)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </Command>
    </MockupFrame>
  );
}
