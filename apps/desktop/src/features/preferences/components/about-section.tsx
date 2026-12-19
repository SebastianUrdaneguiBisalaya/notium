import { CircleDotIcon, CodeIcon, GlobeIcon, TagIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "@notium/i18n/react";
import { openLink } from "@notium/ipc/platform";
import { updateQueryOptions, useQuery, versionQueryOptions } from "@notium/query";
import { Button } from "@notium/ui/components/button";
import { toast } from "@notium/ui/components/toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@notium/ui/components/tooltip";
import logo from "../../../../../../public/notium-logo.png";
import { updateTransport } from "../../../lib/transport";
import { useLibraryUi } from "../../../stores/library-ui";

const repository = "https://github.com/SebastianUrdaneguiBisalaya/notium";
const authorSite = "https://sebastianurdanegui.com";
const links = [
  { label: "about.repository", icon: CodeIcon, url: repository },
  { label: "about.issues", icon: CircleDotIcon, url: `${repository}/issues` },
  { label: "about.releases", icon: TagIcon, url: `${repository}/releases` },
  {
    label: "about.website",
    icon: GlobeIcon,
    url: "https://notium.sebastianurdanegui.com",
  },
] as const;

function Row({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-4">
      <div>
        <p className="text-sm font-medium">{title}</p>
        {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
      </div>
      {children}
    </div>
  );
}

/** What Notium is, who made it, the running version and the check for a new one. */
export function AboutSection() {
  const t = useTranslation();
  const version = useQuery(versionQueryOptions(updateTransport));
  const update = useQuery(updateQueryOptions(updateTransport));
  const setDismissed = useLibraryUi((state) => state.setUpdateDismissed);
  const setSettingsOpen = useLibraryUi((state) => state.setSettingsOpen);
  const status = update.data?.status;
  const available = status === "available";

  let detail = "";
  if (update.isFetching) detail = t("about.checking");
  else if (update.data?.status === "available")
    detail = t("updates.description").replace("{version}", update.data.version);
  else if (status === "upToDate") detail = t("about.upToDate");
  else if (status === "failed") detail = t("about.checkFailed");
  else if (status === "unavailable") detail = t("about.unavailable");

  function open(url: string): void {
    openLink(url).catch(() =>
      toast.add({ type: "error", title: t("canvas.linkFailed") }),
    );
  }

  function check(): void {
    if (!available) return void update.refetch();
    // The announcement takes over from the settings.
    setSettingsOpen(false);
    setDismissed(false);
  }

  return (
    <div>
      <div className="flex flex-col items-start gap-2 border-b pb-5">
        <img src={logo} alt="" className="size-14 invert dark:invert-0" />
        <h4 className="text-lg font-semibold">Notium</h4>
        <p className="max-w-md text-sm text-muted-foreground">{t("about.description")}</p>
        <p className="text-sm text-muted-foreground">
          {t("about.createdBy")}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => open(authorSite)}>
            Sebastian Marat Urdanegui Bisalaya
          </Button>
        </p>
        <div className="flex gap-1">
          {links.map(({ label, icon: Icon, url }) => (
            <Tooltip key={label}>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t(label)}
                    onClick={() => open(url)}
                  />
                }
              >
                <Icon />
              </TooltipTrigger>
              <TooltipContent>{t(label)}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      </div>
      <Row title={t("about.version")}>
        <span className="font-mono text-sm text-muted-foreground">
          {version.data ?? "…"}
        </span>
      </Row>
      <Row title={t("about.license")}>
        <span className="text-sm text-muted-foreground">
          PolyForm Noncommercial 1.0.0
        </span>
      </Row>
      <Row title={t("about.updates")} detail={detail}>
        <Button variant="outline" disabled={update.isFetching} onClick={check}>
          {t(available ? "about.view" : "about.check")}
        </Button>
      </Row>
    </div>
  );
}
