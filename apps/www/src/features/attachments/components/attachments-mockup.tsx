import { FileIcon, FileImageIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import { Input } from "@notium/ui/components/input";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@notium/ui/components/item";
import { MockupFrame } from "../../../components/mockup-frame";

const files = [
  { name: "sync-diagram.png", size: "240 kB", Icon: FileImageIcon },
  { name: "load-test.pdf", size: "1.2 MB", Icon: FileIcon },
] as const;

export function AttachmentsMockup() {
  const t = useTranslation();
  const [search, setSearch] = useState("");
  const shown = files.filter((file) => file.name.includes(search.trim().toLowerCase()));
  return (
    <MockupFrame className="flex h-80 flex-col gap-2 overflow-y-auto p-4">
      <p className="text-xl font-semibold">{t("attachments.title")}</p>
      <Input
        type="search"
        aria-label={t("attachments.search")}
        placeholder={t("attachments.search")}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {shown.map(({ name, size, Icon }) => (
        <Item key={name} variant="outline" size="xs">
          <ItemMedia variant="icon">
            <Icon />
          </ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle className="w-full">
              <span className="truncate">{name}</span>
            </ItemTitle>
            <ItemDescription>
              {t("www.app.workspace")} · {size}
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button type="button" size="xs" variant="outline">
              {t("attachments.open")}
            </Button>
            <Button type="button" size="xs" variant="destructive">
              {t("library.delete")}
            </Button>
          </ItemActions>
        </Item>
      ))}
    </MockupFrame>
  );
}
