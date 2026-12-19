import {
  FileInputIcon,
  FileOutputIcon,
  FolderInputIcon,
  FrameIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslation } from "@notium/i18n/react";
import { MockupFrame } from "../../../components/mockup-frame";

const items = [
  { label: "transfer.importNotes", Icon: FileInputIcon },
  { label: "transfer.importCanvas", Icon: FrameIcon },
  { label: "transfer.importFolder", Icon: FolderInputIcon },
  { label: "transfer.exportWorkspace", Icon: FileOutputIcon },
  { label: "library.deleteWorkspace", Icon: Trash2Icon },
] as const;

/** The menu that opens with a right click on a workspace in the sidebar. */
export function ImportMockup() {
  const t = useTranslation();
  return (
    <MockupFrame className="h-80 bg-sidebar p-4">
      <p className="px-2 text-xs font-medium text-sidebar-foreground/70">
        {t("www.app.workspace")}
      </p>
      <ul className="mt-2 ml-6 w-56 max-w-full rounded-lg bg-popover p-1 shadow-md ring-1 ring-foreground/10">
        {items.map(({ label, Icon }) => (
          <li
            key={label}
            className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-accent [&_svg]:size-4"
          >
            <Icon />
            {t(label)}
          </li>
        ))}
      </ul>
    </MockupFrame>
  );
}
