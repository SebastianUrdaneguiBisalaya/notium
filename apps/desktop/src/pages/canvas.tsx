import { Navigate, useParams } from "@tanstack/react-router";
import { canvasQueryOptions, useQuery } from "@notium/query";
import { ItemFrame } from "../components/item-frame";
import { CanvasView } from "../features/canvas/components/canvas-view";
import { useTabs } from "../features/tabs/store";
import type { DocumentRef } from "../features/tabs/store";
import { libraryTransport } from "../lib/transport";

function OpenCanvas(item: DocumentRef) {
  const { workspaceId, documentId } = item;
  const canvas = useQuery(canvasQueryOptions(libraryTransport, workspaceId, documentId));
  if (!canvas.data) return null;
  return (
    <ItemFrame item={item}>
      <div className="relative min-w-0 flex-1">
        <div className="absolute inset-0">
          <CanvasView key={documentId} canvas={canvas.data} />
        </div>
      </div>
    </ItemFrame>
  );
}

export function CanvasPage() {
  const { canvasId } = useParams({ from: "/app/canvases/$canvasId" });
  const tab = useTabs((state) =>
    state.tabs.find((open) => open?.documentId === canvasId),
  );
  // Tabs are not kept across reloads, so there is nothing to show without one.
  return tab ? <OpenCanvas {...tab} /> : <Navigate to="/" />;
}
