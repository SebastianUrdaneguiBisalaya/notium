import {
  Background,
  ConnectionMode,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
} from "@xyflow/react";
import type { Edge, Node, NodeProps, ReactFlowInstance } from "@xyflow/react";
import { cn } from "cn";
import {
  CircleIcon,
  DiamondIcon,
  FileTextIcon,
  LinkIcon,
  MoveUpRightIcon,
  PaperclipIcon,
  SquareIcon,
  StickyNoteIcon,
  TypeIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import "@xyflow/react/dist/style.css";
import "../canvas.css";

export type CardNode = Node<
  {
    kind: "note" | "text" | "link" | "group";
    title: string;
    body?: string;
    color?: string;
  },
  "card"
>;

const sides = [Position.Top, Position.Right, Position.Bottom, Position.Left];

/** The bold of the card text, as the app renders it. */
function formatted(text: string) {
  return text
    .split("**")
    .map((part, index) => (index % 2 ? <strong key={part}>{part}</strong> : part));
}

function CardNodeView({ data }: NodeProps<CardNode>) {
  const group = data.kind === "group";
  return (
    <div
      className={cn(
        "relative size-full rounded-xl border-2 text-sm text-card-foreground",
        group ? "border-dashed" : "bg-card shadow-sm",
      )}
      style={
        data.color
          ? {
              borderColor: data.color,
              // Groups stay see-through so the edges inside them show.
              backgroundColor: `color-mix(in oklab, ${data.color} 10%, ${group ? "transparent" : "var(--card)"})`,
            }
          : undefined
      }
    >
      {group && (
        <span className="absolute bottom-full left-0 mb-1 max-w-full truncate font-medium">
          {data.title}
        </span>
      )}
      {(data.kind === "note" || data.kind === "link") && (
        <div className="flex size-full flex-col justify-center">
          <div className="flex items-center gap-2 px-3 py-2 font-medium [&_svg]:size-4 [&_svg]:shrink-0">
            {data.kind === "note" ? <FileTextIcon /> : <LinkIcon />}
            <span className="truncate">{data.title}</span>
          </div>
          {data.body && (
            <div className="min-h-0 flex-1 overflow-clip border-t px-3 py-2 break-words whitespace-pre-wrap text-muted-foreground">
              {data.body}
            </div>
          )}
        </div>
      )}
      {data.kind === "text" && (
        <div className="size-full overflow-clip p-3 break-words whitespace-pre-wrap">
          {formatted(data.title)}
        </div>
      )}
      {sides.map((side) => (
        <Handle key={side} id={side} type="source" position={side} />
      ))}
    </div>
  );
}

const nodeTypes = { card: CardNodeView };

/** Leaves room for the toolbar above the board and the zoom controls beside it. */
const fit = {
  padding: { top: "64px", right: "32px", bottom: "32px", left: "72px" },
} as const;

const tools = [
  { tool: "text", Icon: TypeIcon },
  { tool: "card", Icon: StickyNoteIcon },
  { tool: "rectangle", Icon: SquareIcon },
  { tool: "ellipse", Icon: CircleIcon },
  { tool: "diamond", Icon: DiamondIcon },
  { tool: "arrow", Icon: MoveUpRightIcon },
  { tool: "file", Icon: PaperclipIcon },
] as const;

export const edge = (
  source: string,
  target: string,
  from = Position.Right,
  to = Position.Left,
  label?: string,
): Edge => ({
  id: `${source}-${target}`,
  source,
  target,
  sourceHandle: from,
  targetHandle: to,
  label,
  markerEnd: { type: MarkerType.ArrowClosed },
});

export const card = (
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  data: CardNode["data"],
): CardNode => ({ id, type: "card", position: { x, y }, width, height, data });

export function Board({ nodes, edges }: { nodes: CardNode[]; edges: Edge[] }) {
  const t = useTranslation();
  const frame = useRef<HTMLDivElement>(null);
  const [flow, setFlow] = useState<ReactFlowInstance<CardNode> | null>(null);

  // Keeps the whole board in view once the canvas has a size, and when it changes.
  useEffect(() => {
    const element = frame.current;
    if (!flow || !element) return;
    const observer = new ResizeObserver(() => void flow.fitView(fit));
    observer.observe(element);
    return () => observer.disconnect();
  }, [flow]);

  return (
    <div ref={frame} className="relative size-full">
      <ReactFlow
        className="canvas-board"
        defaultNodes={nodes}
        defaultEdges={edges}
        nodeTypes={nodeTypes}
        connectionMode={ConnectionMode.Loose}
        fitView
        fitViewOptions={fit}
        minZoom={0.1}
        zoomOnScroll={false}
        preventScrolling={false}
        onInit={setFlow}
      >
        <Background size={1.5} />
        <Controls showInteractive={false} fitViewOptions={fit} />
      </ReactFlow>
      <div
        role="toolbar"
        aria-label={t("canvas.tools")}
        className="absolute top-2 left-1/2 z-10 flex -translate-x-1/2 gap-0.5 rounded-lg border bg-card p-1"
      >
        {tools.map(({ tool, Icon }) => (
          <Button
            key={tool}
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t(`canvas.${tool}`)}
          >
            <Icon />
          </Button>
        ))}
      </div>
    </div>
  );
}
