import { cn } from "cn";
import { useState } from "react";
import { useLocale, useTranslation } from "@notium/i18n/react";
import { Badge } from "@notium/ui/components/badge";
import { Button } from "@notium/ui/components/button";
import { MockupFrame } from "../../../components/mockup-frame";

const changeStyle = {
  unchanged: "text-muted-foreground",
  removed: "bg-destructive/15 line-through",
  added: "bg-green-500/15",
} as const;

const changeMark = { unchanged: "", removed: "−", added: "+" } as const;

const changes = [
  { kind: "unchanged", text: "www.mock.history.context" },
  { kind: "removed", text: "www.mock.history.removed" },
  { kind: "added", text: "www.mock.history.added1" },
  { kind: "added", text: "www.mock.history.added2" },
] as const;

const revisions = [
  { revision: 15, savedAt: "2026-03-12T16:42:10Z" },
  { revision: 14, savedAt: "2026-03-12T15:05:31Z" },
  { revision: 13, savedAt: "2026-03-12T11:20:02Z" },
  { revision: 12, savedAt: "2026-03-12T09:14:47Z" },
] as const;

/** The content of the app's history sheet. */
export function HistoryMockup() {
  const t = useTranslation();
  const locale = useLocale();
  const [selected, setSelected] = useState<number>(12);
  // A fixed zone keeps the server and the browser rendering the same text.
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "medium", timeZone: "UTC" });

  return (
    <MockupFrame className="flex grow flex-col bg-popover">
      <div className="flex flex-col gap-0.5 p-4">
        <p className="text-base font-medium">{t("history.title")}</p>
        <p className="text-sm text-muted-foreground">{t("history.description")}</p>
      </div>
      <div className="px-4 pb-2">
        <p className="py-2 text-xs font-medium text-muted-foreground">
          {day.format(new Date(revisions[0].savedAt))}
        </p>
        <ul className="space-y-0.5">
          {revisions.map(({ revision, savedAt }) => (
            <li key={revision}>
              <Button
                type="button"
                size="sm"
                variant={revision === selected ? "secondary" : "ghost"}
                className="w-full justify-between"
                disabled={revision === revisions[0].revision}
                onClick={() => setSelected(revision)}
              >
                <span className="tabular-nums">{time.format(new Date(savedAt))}</span>
                {revision === revisions[0].revision ? (
                  <Badge variant="outline">{t("history.current")}</Badge>
                ) : (
                  <span className="text-xs font-normal text-muted-foreground">
                    {t("history.version")} {revision}
                  </span>
                )}
              </Button>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-auto flex flex-col gap-3 border-t p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">
            {t("history.since")} {selected}
          </p>
          <div className="flex gap-1 tabular-nums">
            <Badge variant="secondary" className={changeStyle.added}>
              +2
            </Badge>
            <Badge variant="secondary" className="bg-destructive/15">
              −1
            </Badge>
          </div>
        </div>
        <div className="rounded-lg border py-2 font-mono text-xs leading-5">
          {changes.map(({ kind, text }) => (
            <div key={text} className={cn("flex px-2", changeStyle[kind])}>
              <span aria-hidden className="w-4 shrink-0 select-none">
                {changeMark[kind]}
              </span>
              <span className="min-w-0 break-words whitespace-pre-wrap">{t(text)}</span>
            </div>
          ))}
        </div>
        <Button type="button">{t("history.restore")}</Button>
      </div>
    </MockupFrame>
  );
}
