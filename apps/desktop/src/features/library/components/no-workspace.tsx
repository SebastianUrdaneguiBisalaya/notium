import { useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@notium/ui/components/empty";
import { WorkspaceDialog } from "./workspace-dialog";

/** Fills the page until there is a workspace to hold documents. */
export function NoWorkspace() {
  const t = useTranslation();
  const [creating, setCreating] = useState(false);

  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{t("library.noDocuments")}</EmptyTitle>
        <EmptyDescription>{t("library.createWorkspaceFirst")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          type="button"
          className="border-border bg-white text-neutral-900 hover:bg-white/90"
          onClick={() => setCreating(true)}
        >
          {t("library.createWorkspace")}
        </Button>
      </EmptyContent>
      {creating && <WorkspaceDialog open={creating} onOpenChange={setCreating} />}
    </Empty>
  );
}
