import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { DownloadProgress } from "@notium/ipc";
import {
  installUpdateOptions,
  updateQueryOptions,
  useMutation,
  useQuery,
} from "@notium/query";
import { Button } from "@notium/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@notium/ui/components/dialog";
import { Progress, ProgressLabel, ProgressValue } from "@notium/ui/components/progress";
import { updateTransport } from "../../lib/transport";
import { useLibraryUi } from "../../stores/library-ui";

/** Announces a new version, with its notes, the download button and its progress. */
export function UpdateDialog() {
  const t = useTranslation();
  const update = useQuery(updateQueryOptions(updateTransport)).data;
  const dismissed = useLibraryUi((state) => state.updateDismissed);
  const setDismissed = useLibraryUi((state) => state.setUpdateDismissed);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const install = useMutation(installUpdateOptions(updateTransport, setProgress));
  if (update?.status !== "available" || dismissed) return null;

  const percent = progress?.total
    ? Math.min(100, (progress.downloaded / progress.total) * 100)
    : null;

  return (
    <Dialog
      open
      // Closing mid-download would hide the only sign that something is happening.
      onOpenChange={(open) => !open && !install.isPending && setDismissed(true)}
    >
      <DialogContent className="sm:max-w-lg" showCloseButton={!install.isPending}>
        <DialogHeader>
          <DialogTitle>{t("updates.title")}</DialogTitle>
          <DialogDescription>
            {t("updates.description").replace("{version}", update.version)}
          </DialogDescription>
        </DialogHeader>
        {update.notes && (
          <div className="max-h-72 overflow-auto text-sm whitespace-pre-wrap">
            {update.notes}
          </div>
        )}
        {install.isPending && (
          <Progress value={percent}>
            <ProgressLabel>{t("updates.downloading")}</ProgressLabel>
            <ProgressValue />
          </Progress>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={install.isPending}
            onClick={() => setDismissed(true)}
          >
            {t("updates.later")}
          </Button>
          <Button
            disabled={install.isPending}
            onClick={() => {
              setProgress(null);
              install.mutate();
            }}
          >
            {t("updates.install")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
