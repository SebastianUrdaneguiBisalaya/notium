import { Handle, NodeResizer, Position, useReactFlow } from "@xyflow/react";
import type { NodeProps } from "@xyflow/react";
import { cn } from "cn";
import { useCallback } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Textarea } from "@notium/ui/components/textarea";
import { cssColor } from "../content";
import type { CardNode } from "../content";
import { useCanvasEditing } from "../editing";
import {
  AttachmentCard,
  CanvasCard,
  LinkCard,
  NoteCard,
  Unavailable,
} from "./card-content";
import { ArrowFigure, ShapeFigure } from "./figures";

const sides = [Position.Top, Position.Right, Position.Bottom, Position.Left];

export function CardNodeView({ id, data, selected, width, height }: NodeProps<CardNode>) {
  const t = useTranslation();
  const flow = useReactFlow<CardNode>();
  const editing = useCanvasEditing((state) => state.cardId === id);
  const edit = useCanvasEditing((state) => state.edit);
  const color = cssColor(data.color);
  const { content } = data;
  const focus = useCallback((field: HTMLTextAreaElement | null) => field?.focus(), []);

  const group = content.type === "group";
  const arrow = content.type === "arrow";
  const freeText = content.type === "freeText";
  // Cards have a box around them; drawn elements only show themselves.
  const drawn = arrow || freeText || content.type === "shape";

  return (
    <div
      className={cn(
        "relative size-full text-sm text-card-foreground",
        !drawn && "rounded-xl border-2",
        !drawn && (group ? "border-dashed" : "bg-card shadow-sm"),
      )}
      style={
        drawn
          ? { color }
          : {
              borderColor: color,
              backgroundColor:
                color &&
                `color-mix(in oklab, ${color} 10%, ${group ? "transparent" : "var(--card)"})`,
            }
      }
      onDoubleClick={() => (content.type === "text" || freeText) && edit(id)}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={drawn ? 20 : 120}
        minHeight={drawn ? 20 : 60}
      />
      {!arrow &&
        !freeText &&
        sides.map((side) => (
          <Handle key={side} id={side} type="source" position={side} />
        ))}
      {content.type === "shape" && <ShapeFigure shape={content.shape} color={color} />}
      {content.type === "arrow" && (
        <ArrowFigure
          width={width ?? 0}
          height={height ?? 0}
          reverseX={content.reverseX}
          reverseY={content.reverseY}
        />
      )}
      {data.unavailable && <Unavailable />}
      {content.type === "note" && <NoteCard noteId={content.noteId} />}
      {content.type === "canvas" && <CanvasCard canvasId={content.canvasId} />}
      {content.type === "attachment" && !data.unavailable && (
        <AttachmentCard attachmentId={content.attachmentId} />
      )}
      {content.type === "link" && <LinkCard url={content.url} />}
      {group && content.label && (
        <span className="absolute bottom-full left-0 mb-1 max-w-full truncate font-medium">
          {content.label}
        </span>
      )}
      {(content.type === "text" || content.type === "freeText") &&
        (editing ? (
          <Textarea
            ref={focus}
            aria-label={t("canvas.cardText")}
            className="nodrag nowheel size-full resize-none rounded-xl border-0 bg-transparent dark:bg-transparent"
            defaultValue={content.text}
            onBlur={(event) => {
              edit(null);
              // Text with nothing written would be invisible on the canvas.
              if (freeText && !event.currentTarget.value.trim()) {
                void flow.deleteElements({ nodes: [{ id }] });
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") event.currentTarget.blur();
            }}
            onChange={(event) =>
              flow.updateNodeData(id, {
                content: { type: content.type, text: event.target.value },
              })
            }
          />
        ) : (
          <div className="nowheel size-full overflow-auto p-3 break-words whitespace-pre-wrap">
            {content.text || (
              <span className="text-muted-foreground">{t("canvas.emptyCard")}</span>
            )}
          </div>
        ))}
    </div>
  );
}
