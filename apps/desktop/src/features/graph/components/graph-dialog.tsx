import type Graphology from "graphology";
import { MaximizeIcon, ZoomInIcon, ZoomOutIcon } from "lucide-react";
import { useMemo, useState } from "react";
import type { Camera } from "sigma";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@notium/ui/components/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@notium/ui/components/tooltip";
import type { Palette } from "../graph";
import { GraphView } from "./graph-view";

interface GraphDialogProps {
  graph: Graphology;
  palette: Palette;
  onOpen(id: string, kind: string): void;
  onClose(): void;
}

/** The local graph with room to explore it. */
export function GraphDialog({ graph, palette, onOpen, onClose }: GraphDialogProps) {
  const t = useTranslation();
  const [camera, setCamera] = useState<Camera | null>(null);
  // Its own copy: two layouts moving the same dots would fight each other.
  const copy = useMemo(() => graph.copy(), [graph]);
  const controls = [
    {
      label: t("graph.zoomIn"),
      Icon: ZoomInIcon,
      run: (target: Camera) => target.zoomIn(),
    },
    {
      label: t("graph.zoomOut"),
      Icon: ZoomOutIcon,
      run: (target: Camera) => target.zoomOut(),
    },
    {
      label: t("graph.fit"),
      Icon: MaximizeIcon,
      run: (target: Camera) => target.reset(),
    },
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[80vh] flex-col sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{t("graph.local")}</DialogTitle>
        </DialogHeader>
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg border">
          <GraphView
            graph={copy}
            palette={palette}
            search=""
            onOpen={onOpen}
            onCamera={setCamera}
            padding={160}
          />
          <div className="absolute right-3 bottom-3 flex flex-col gap-1">
            {controls.map(({ label, Icon, run }) => (
              <Tooltip key={label}>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={label}
                      onClick={() => {
                        if (camera) void run(camera);
                      }}
                    />
                  }
                >
                  <Icon />
                </TooltipTrigger>
                <TooltipContent side="left">{label}</TooltipContent>
              </Tooltip>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
