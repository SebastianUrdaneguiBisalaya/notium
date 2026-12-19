import { Handle, NodeResizer, Position, useReactFlow } from "@xyflow/react";
import type { NodeProps } from "@xyflow/react";
import { cn } from "cn";
import { useRef } from "react";
import { useTranslation } from "@notium/i18n/react";
import { cssColor, hasText } from "../content";
import type { CardNode } from "../content";
import { useCanvasEditing } from "../editing";
import {
  AttachmentCard,
  CanvasCard,
  LinkCard,
  NoteCard,
  Unavailable,
} from "./card-content";
import { CardText } from "./card-text";
import { ArrowFigure, ShapeFigure } from "./figures";

const sides = [Position.Top, Position.Right, Position.Bottom, Position.Left];

/** The largest box that stays within the outline of each figure. */
const textBox = {
  rectangle: "inset-2",
  ellipse: "inset-[15%]",
  diamond: "inset-1/4",
} as const;

export function CardNodeView({ id, data, selected, width, height }: NodeProps<CardNode>) {
  const t = useTranslation();
  const flow = useReactFlow<CardNode>();
  const editing = useCanvasEditing((state) => state.cardId === id);
  const edit = useCanvasEditing((state) => state.edit);
  const color = cssColor(data.color);
  const { content } = data;
  const resizing = useRef<{ width: number; height: number; scale: number } | null>(null);

  const group = content.type === "group";
  const arrow = content.type === "arrow";
  const freeText = content.type === "freeText";
  // Resizing a box only rewraps its text; free text grows with its size.
  const scale = freeText ? (data.scale ?? 100) / 100 : 1;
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
      onDoubleClick={() => hasText(content) && edit(id)}
    >
      {content.type === "shape" && <ShapeFigure shape={content.shape} color={color} />}
      {content.type === "arrow" && (
        <ArrowFigure
          width={width ?? 0}
          height={height ?? 0}
          reverseX={content.reverseX}
          reverseY={content.reverseY}
        />
      )}
      <div
        className="size-full rounded-[inherit]"
        style={
          scale === 1
            ? undefined
            : {
                width: `${100 / scale}%`,
                height: `${100 / scale}%`,
                transform: `scale(${scale})`,
                transformOrigin: "0 0",
              }
        }
      >
        {data.unavailable && <Unavailable />}
        {content.type === "note" && (
          <NoteCard noteId={content.noteId} selected={selected} />
        )}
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
        {(content.type === "text" || content.type === "freeText") && (
          <CardText
            text={content.text}
            editing={editing}
            selected={selected}
            placeholder={t("canvas.emptyCard")}
            onChange={(text) =>
              flow.updateNodeData(id, { content: { type: content.type, text } })
            }
            onDone={(text) => {
              edit(null);
              // Text with nothing written would be invisible on the canvas.
              if (freeText && !text.trim()) {
                void flow.deleteElements({ nodes: [{ id }] });
              }
            }}
          />
        )}
        {content.type === "shape" && (
          <CardText
            text={content.text}
            editing={editing}
            selected={selected}
            centered
            // Keeps the text within the outline of round and pointed figures.
            className={textBox[content.shape]}
            onChange={(text) =>
              flow.updateNodeData(id, {
                content: { type: "shape", shape: content.shape, text },
              })
            }
            onDone={() => edit(null)}
          />
        )}
      </div>
      <NodeResizer
        isVisible={selected}
        minWidth={drawn ? 20 : 120}
        minHeight={drawn ? 20 : 60}
        keepAspectRatio={freeText}
        onResizeStart={(_, size) => {
          resizing.current = { ...size, scale: data.scale ?? 100 };
        }}
        onResize={(_, size) => {
          const start = resizing.current;
          if (!start || !freeText) return;
          // Grows with the smaller side, as the proportions are kept.
          const grown =
            start.scale * Math.min(size.width / start.width, size.height / start.height);
          flow.updateNodeData(id, {
            scale: Math.min(10_000, Math.max(10, Math.round(grown))),
          });
        }}
      />
      {!arrow &&
        !freeText &&
        sides.map((side) => (
          <Handle key={side} id={side} type="source" position={side} />
        ))}
    </div>
  );
}
