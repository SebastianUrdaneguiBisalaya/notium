import { useTranslation } from "@notium/i18n/react";
import { compactDatabaseOptions, useMutation } from "@notium/query";
import { Button } from "@notium/ui/components/button";
import { libraryTransport } from "../../../lib/transport";

export function CompactDatabase() {
  const t = useTranslation();
  const compact = useMutation(compactDatabaseOptions(libraryTransport));

  return (
    <div className="flex flex-col gap-3 border-b py-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-medium">{t("settings.compact")}</p>
        <p className="text-sm text-muted-foreground">
          {t("settings.compactDescription")}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={compact.isPending}
        onClick={() => compact.mutate()}
      >
        {t(compact.isPending ? "settings.compacting" : "settings.compactAction")}
      </Button>
    </div>
  );
}
