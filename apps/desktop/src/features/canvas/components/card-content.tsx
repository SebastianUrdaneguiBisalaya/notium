import { FileIcon, FileTextIcon, FileXIcon, FrameIcon, LinkIcon } from "lucide-react";
import { useContext } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "@notium/i18n/react";
import { fileUrl } from "@notium/ipc/platform";
import {
  attachmentQueryOptions,
  canvasesQueryOptions,
  documentQueryOptions,
  documentsQueryOptions,
  useQuery,
} from "@notium/query";
import { libraryTransport } from "../../../lib/transport";
import { CanvasWorkspace } from "../context";
import { useScrollWhenSelected } from "./use-scroll-when-selected";

const image = /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i;

function Header({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 px-3 py-2 font-medium [&_svg]:size-4 [&_svg]:shrink-0">
      {icon}
      <span className="truncate">{title}</span>
    </div>
  );
}

export function Unavailable() {
  const t = useTranslation();
  return (
    <div className="flex size-full items-center justify-center gap-2 p-3 text-center text-muted-foreground">
      <FileXIcon className="size-4 shrink-0" />
      {t("canvas.unavailable")}
    </div>
  );
}

export function NoteCard({ noteId, selected }: { noteId: string; selected: boolean }) {
  const scrollable = useScrollWhenSelected(selected);
  const workspaceId = useContext(CanvasWorkspace);
  const notes = useQuery(documentsQueryOptions(libraryTransport, workspaceId));
  const summary = notes.data?.find((note) => note.id === noteId);
  const note = useQuery({
    ...documentQueryOptions(libraryTransport, workspaceId, noteId),
    enabled: summary !== undefined,
  });
  if (notes.data && !summary) return <Unavailable />;
  return (
    <div className="flex size-full flex-col">
      <Header icon={<FileTextIcon />} title={summary?.title ?? "…"} />
      <div
        ref={scrollable}
        className="nowheel min-h-0 flex-1 overflow-clip border-t px-3 py-2 break-words whitespace-pre-wrap text-muted-foreground"
      >
        {note.data?.markdown}
      </div>
    </div>
  );
}

export function CanvasCard({ canvasId }: { canvasId: string }) {
  const workspaceId = useContext(CanvasWorkspace);
  const canvases = useQuery(canvasesQueryOptions(libraryTransport, workspaceId));
  const summary = canvases.data?.find((canvas) => canvas.id === canvasId);
  if (canvases.data && !summary) return <Unavailable />;
  return <Header icon={<FrameIcon />} title={summary?.title ?? "…"} />;
}

export function AttachmentCard({ attachmentId }: { attachmentId: string }) {
  const workspaceId = useContext(CanvasWorkspace);
  const file = useQuery(
    attachmentQueryOptions(libraryTransport, workspaceId, attachmentId),
  );
  if (!file.data) return null;
  const { fileName } = file.data.attachment;
  if (!image.test(fileName)) return <Header icon={<FileIcon />} title={fileName} />;
  return (
    <img
      src={fileUrl(file.data.path)}
      alt={fileName}
      draggable={false}
      className="size-full rounded-[inherit] object-contain"
    />
  );
}

export function LinkCard({ url }: { url: string }) {
  return (
    <div className="flex size-full flex-col justify-center">
      <Header icon={<LinkIcon />} title={url} />
    </div>
  );
}
