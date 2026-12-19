import { FileTextIcon, FrameIcon } from "lucide-react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@notium/ui/components/item";
import { MockupFrame } from "../../../components/mockup-frame";

const groups = [
  { heading: "trash.notes", title: "www.mock.trash.note", Icon: FileTextIcon },
  { heading: "trash.canvass", title: "www.mock.trash.canvas", Icon: FrameIcon },
] as const;

export function TrashMockup() {
  const t = useTranslation();
  return (
    <MockupFrame className="flex h-80 flex-col gap-2 overflow-y-auto p-4">
      <p className="text-xl font-semibold">{t("trash.title")}</p>
      {groups.map(({ heading, title, Icon }) => (
        <div key={title} className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-muted-foreground">{t(heading)}</p>
          <Item variant="outline" size="xs">
            <ItemMedia variant="icon">
              <Icon />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{t(title)}</ItemTitle>
              <ItemDescription>{t("www.app.workspace")}</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button type="button" size="xs" variant="outline">
                {t("trash.restore")}
              </Button>
              <Button type="button" size="xs" variant="destructive">
                {t("trash.purge")}
              </Button>
            </ItemActions>
          </Item>
        </div>
      ))}
    </MockupFrame>
  );
}
