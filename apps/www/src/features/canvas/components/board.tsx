import {
  Background,
  ConnectionMode,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
} from "@xyflow/react";
import type { Edge, Node, NodeProps } from "@xyflow/react";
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
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import "@xyflow/react/dist/style.css";
import "../canvas.css";

type CardNode = Node<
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
              backgroundColor: `color-mix(in oklab, ${data.color} 10%, var(--card))`,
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

const tools = [
  { tool: "text", Icon: TypeIcon },
  { tool: "card", Icon: StickyNoteIcon },
  { tool: "rectangle", Icon: SquareIcon },
  { tool: "ellipse", Icon: CircleIcon },
  { tool: "diamond", Icon: DiamondIcon },
  { tool: "arrow", Icon: MoveUpRightIcon },
  { tool: "file", Icon: PaperclipIcon },
] as const;

const edge = (id: string, source: string, target: string): Edge => ({
  id,
  source,
  target,
  sourceHandle: "right",
  targetHandle: "left",
  markerEnd: { type: MarkerType.ArrowClosed },
});

const card = (
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  data: CardNode["data"],
): CardNode => ({ id, type: "card", position: { x, y }, width, height, data });

export function Board() {
  const t = useTranslation();
  const nodes = [
    card("group", -20, -30, 260, 270, {
      kind: "group",
      title: t("www.mock.canvas.group"),
    }),
    card("note", 0, 0, 220, 130, {
      kind: "note",
      title: t("www.app.note"),
      body: t("www.app.folder"),
    }),
    card("text", 0, 160, 220, 60, {
      kind: "text",
      title: t("www.mock.canvas.card"),
      color: "#eab308",
    }),
    card("api", 330, 10, 230, 100, {
      kind: "note",
      title: t("www.app.api"),
      body: "GET /projects",
      color: "#06b6d4",
    }),
    card("link", 330, 170, 230, 44, { kind: "link", title: "https://docs.rs/turso" }),
  ];

  return (
    <>
      <ReactFlow
        className="canvas-board"
        defaultNodes={nodes}
        defaultEdges={[edge("a", "note", "api"), edge("b", "text", "link")]}
        nodeTypes={nodeTypes}
        connectionMode={ConnectionMode.Loose}
        fitView
        fitViewOptions={{ padding: 0.15 }}
        minZoom={0.1}
        zoomOnScroll={false}
        preventScrolling={false}
      >
        <Background size={1.5} />
        <Controls showInteractive={false} />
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
    </>
  );
}
