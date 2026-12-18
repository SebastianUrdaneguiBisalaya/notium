import { FileInputIcon, FolderInputIcon, FrameIcon } from "lucide-react";
import { useTranslation } from "@notium/i18n/react";
import type { ImportRequest } from "@notium/query";
import { ContextMenuItem } from "@notium/ui/components/context-menu";

interface ImportMenuItemsProps {
  /** Where to import; the workspace root if null. */
  folderId: string | null;
  onImport(request: ImportRequest): void;
}

/** The import actions shared by the workspace and folder menus. */
export function ImportMenuItems({ folderId, onImport }: ImportMenuItemsProps) {
  const t = useTranslation();
  return (
    <>
      <ContextMenuItem onClick={() => onImport({ kind: "notes", folderId })}>
        <FileInputIcon />
        {t("transfer.importNotes")}
      </ContextMenuItem>
      <ContextMenuItem onClick={() => onImport({ kind: "canvas", folderId })}>
        <FrameIcon />
        {t("transfer.importCanvas")}
      </ContextMenuItem>
      <ContextMenuItem onClick={() => onImport({ kind: "folder", folderId })}>
        <FolderInputIcon />
        {t("transfer.importFolder")}
      </ContextMenuItem>
    </>
  );
}
