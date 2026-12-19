import { cn } from "cn";
import { FileTextIcon, FrameIcon } from "lucide-react";
import { useTranslation } from "@notium/i18n/react";
import { Badge } from "@notium/ui/components/badge";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@notium/ui/components/item";
import { Separator } from "@notium/ui/components/separator";
import { LocalGraph } from "../../graph/components/local-graph";

const items = [
  { title: "www.app.standup", canvas: false },
  { title: "www.app.debug", canvas: false },
  { title: "www.app.architecture", canvas: true },
] as const;

export function BacklinksPanel({ className }: { className?: string }) {
  const t = useTranslation();
  return (
    <aside
      aria-label={t("backlinks.title")}
      className={cn(
        "flex w-72 shrink-0 flex-col gap-3 border-l px-3 pt-12 pb-4",
        className,
      )}
    >
      <div className="flex h-72 max-h-1/2 shrink-0 flex-col gap-2">
        <h2 className="px-1 text-xs font-medium text-muted-foreground uppercase">
          {t("graph.links")}
        </h2>
        <LocalGraph />
      </div>
      <Separator />
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <h2 className="flex items-center justify-between px-1 text-xs font-medium text-muted-foreground uppercase">
          {t("backlinks.title")}
          <Badge variant="secondary">{items.length}</Badge>
        </h2>
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-auto">
          {items.map(({ title, canvas }) => (
            <Item key={title} size="xs" variant="outline">
              <ItemMedia variant="icon">
                {canvas ? <FrameIcon /> : <FileTextIcon />}
              </ItemMedia>
              <ItemContent className="min-w-0">
                <ItemTitle className="w-full">
                  <span className="truncate">{t(title)}</span>
                </ItemTitle>
                <ItemDescription>
                  {t(canvas ? "backlinks.canvas" : "backlinks.note")}
                </ItemDescription>
              </ItemContent>
            </Item>
          ))}
        </div>
      </div>
    </aside>
  );
}
