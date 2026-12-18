import { formatHotkey } from "@usehotkeys/core";
import {
  CircleIcon,
  DiamondIcon,
  MoveUpRightIcon,
  PaperclipIcon,
  SquareIcon,
  StickyNoteIcon,
  TypeIcon,
} from "lucide-react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import { Kbd } from "@notium/ui/components/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@notium/ui/components/tooltip";
import { appHotkeys } from "../../../lib/hotkeys";

export const canvasTools = [
  { tool: "text", icon: TypeIcon, hotkey: appHotkeys.canvasText },
  { tool: "card", icon: StickyNoteIcon, hotkey: appHotkeys.canvasCard },
  { tool: "rectangle", icon: SquareIcon, hotkey: appHotkeys.canvasSquare },
  { tool: "ellipse", icon: CircleIcon, hotkey: appHotkeys.canvasCircle },
  { tool: "diamond", icon: DiamondIcon, hotkey: appHotkeys.canvasDiamond },
  { tool: "arrow", icon: MoveUpRightIcon, hotkey: appHotkeys.canvasArrow },
  { tool: "file", icon: PaperclipIcon, hotkey: appHotkeys.canvasFile },
] as const;

export type CanvasTool = (typeof canvasTools)[number]["tool"];

interface CanvasToolbarProps {
  /** Whether the next drag on the canvas draws an arrow. */
  drawing: boolean;
  onPick(tool: CanvasTool): void;
}

/** The elements that can be placed on the canvas. */
export function CanvasToolbar({ drawing, onPick }: CanvasToolbarProps) {
  const t = useTranslation();
  return (
    <div
      role="toolbar"
      aria-label={t("canvas.tools")}
      className="absolute top-2 left-1/2 z-10 flex -translate-x-1/2 gap-0.5 rounded-lg border bg-card p-1"
    >
      {canvasTools.map(({ tool, icon: Icon, hotkey }) => (
        <Tooltip key={tool}>
          <TooltipTrigger
            render={
              <Button
                type="button"
                size="icon-sm"
                variant={drawing && tool === "arrow" ? "secondary" : "ghost"}
                aria-label={t(`canvas.${tool}`)}
                onClick={() => onPick(tool)}
              />
            }
          >
            <Icon />
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {t(`canvas.${tool}`)}
            <Kbd>{formatHotkey(hotkey)}</Kbd>
          </TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}
