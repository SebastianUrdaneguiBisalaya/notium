import { Handle, NodeResizer, Position, useReactFlow } from "@xyflow/react";
import type { NodeProps } from "@xyflow/react";
import { useCallback } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Textarea } from "@notium/ui/components/textarea";
import { cssColor } from "../content";
import type { CardNode } from "../content";
import { useCanvasEditing } from "../editing";

const sides = [Position.Top, Position.Right, Position.Bottom, Position.Left];

export function CardNodeView({ id, data, selected }: NodeProps<CardNode>) {
  const t = useTranslation();
  const flow = useReactFlow<CardNode>();
  const editing = useCanvasEditing((state) => state.cardId === id);
  const edit = useCanvasEditing((state) => state.edit);
  const color = cssColor(data.color);
  const { content } = data;
  const focus = useCallback((field: HTMLTextAreaElement | null) => field?.focus(), []);

  return (
    <div
      className="size-full rounded-xl border-2 bg-card text-sm text-card-foreground shadow-sm"
      style={{
        borderColor: color,
        backgroundColor: color && `color-mix(in oklab, ${color} 10%, var(--card))`,
      }}
      onDoubleClick={() => content.type === "text" && edit(id)}
    >
      <NodeResizer isVisible={selected} minWidth={120} minHeight={60} />
      {sides.map((side) => (
        <Handle key={side} id={side} type="source" position={side} />
      ))}
      {content.type !== "text" && (
        // Other kinds of card are kept as they are until they can be shown.
        <p className="p-3 text-muted-foreground">{t("canvas.unsupportedCard")}</p>
      )}
      {content.type === "text" &&
        (editing ? (
          <Textarea
            ref={focus}
            aria-label={t("canvas.cardText")}
            className="nodrag nowheel size-full resize-none rounded-xl border-0 bg-transparent dark:bg-transparent"
            defaultValue={content.text}
            onBlur={() => edit(null)}
            onKeyDown={(event) => {
              if (event.key === "Escape") event.currentTarget.blur();
            }}
            onChange={(event) =>
              flow.updateNodeData(id, {
                content: { type: "text", text: event.target.value },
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
