import { useHotkeys } from "@usehotkeys/react";
import {
  addEdge,
  Background,
  ConnectionMode,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import type { Connection, Viewport } from "@xyflow/react";
import {
  ArrowRightIcon,
  MaximizeIcon,
  PaletteIcon,
  PencilIcon,
  StickyNoteIcon,
  Trash2Icon,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { Canvas_Serialize } from "@notium/ipc";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@notium/ui/components/context-menu";
import { appHotkeys } from "../../../lib/hotkeys";
import { libraryTransport } from "../../../lib/transport";
import { canvasColors, fromFlow, styleEdge, toFlow } from "../content";
import type { CardEdge, CardNode } from "../content";
import { useCanvasEditing } from "../editing";
import { useCanvasAutosave } from "../use-canvas-autosave";
import { CardNodeView } from "./card-node";
import { EdgeLabelDialog } from "./edge-label-dialog";
import "@xyflow/react/dist/style.css";

const nodeTypes = { card: CardNodeView };

/** What was right clicked. */
type Target =
  | { kind: "pane"; x: number; y: number }
  | { kind: "node" | "edge"; id: string };

const directions = [
  { key: "canvas.directionNone", fromEnd: "none", toEnd: "none" },
  { key: "canvas.directionForward", fromEnd: "none", toEnd: "arrow" },
  { key: "canvas.directionBoth", fromEnd: "arrow", toEnd: "arrow" },
] as const;

function Board({ canvas }: { canvas: Canvas_Serialize }) {
  const t = useTranslation();
  const flow = useReactFlow<CardNode, CardEdge>();
  const [initial] = useState(() => toFlow(canvas.content));
  const [nodes, setNodes, onNodesChange] = useNodesState<CardNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<CardEdge>(initial.edges);
  const [target, setTarget] = useState<Target>({ kind: "pane", x: 0, y: 0 });
  const [labelled, setLabelled] = useState<CardEdge | null>(null);
  const edit = useCanvasEditing((state) => state.edit);
  const board = useRef<HTMLDivElement>(null);
  const { workspaceId, id: canvasId } = canvas.summary;
  const content = useMemo(() => fromFlow(nodes, edges), [nodes, edges]);
  useCanvasAutosave(workspaceId, canvasId, content);

  function addCard(screen: { x: number; y: number }): void {
    const id = crypto.randomUUID();
    const position = flow.screenToFlowPosition(screen);
    setNodes((current) => [
      ...current,
      {
        id,
        type: "card",
        position,
        width: 240,
        height: 120,
        data: { content: { type: "text", text: "" }, color: null },
      },
    ]);
    edit(id);
  }

  function addCardAtCenter(): void {
    const area = board.current?.getBoundingClientRect();
    if (!area) return;
    addCard({ x: area.x + area.width / 2 - 120, y: area.y + area.height / 2 - 60 });
  }

  useHotkeys(appHotkeys.addCanvasCard, addCardAtCenter, {
    label: t("shortcuts.addCanvasCard"),
  });
  useHotkeys(appHotkeys.fitCanvas, () => void flow.fitView(), {
    label: t("shortcuts.fitCanvas"),
  });

  function connect(connection: Connection): void {
    setEdges((current) =>
      addEdge(
        styleEdge({
          ...connection,
          id: crypto.randomUUID(),
          data: { color: null, fromEnd: null, toEnd: null },
        }),
        current,
      ),
    );
  }

  function changeEdge(id: string, change: (edge: CardEdge) => CardEdge): void {
    setEdges((current) =>
      current.map((edge) => (edge.id === id ? styleEdge(change(edge)) : edge)),
    );
  }

  function recolor(color: string | null): void {
    if (target.kind === "node") flow.updateNodeData(target.id, { color });
    if (target.kind === "edge") {
      changeEdge(target.id, (edge) =>
        edge.data ? { ...edge, data: { ...edge.data, color } } : edge,
      );
    }
  }

  function remember(event: MouseEvent | globalThis.MouseEvent, next: Target): void {
    // The canvas menu opens on top of the browser's, which is suppressed by it.
    event.preventDefault();
    setTarget(next);
  }

  function saveViewport({ x, y, zoom }: Viewport): void {
    // Losing where the canvas was scrolled to is not worth a message.
    void libraryTransport
      .setCanvasViewport(workspaceId, canvasId, {
        x: Math.round(x),
        y: Math.round(y),
        zoomPercent: Math.round(zoom * 100),
      })
      .catch(() => null);
  }

  const targetNode =
    target.kind === "node" ? nodes.find((node) => node.id === target.id) : undefined;
  const { viewport } = canvas;

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={<div ref={board} className="size-full" />}
        onDoubleClick={(event) => {
          const { target: element } = event;
          if (
            element instanceof Element &&
            element.classList.contains("react-flow__pane")
          ) {
            addCard({ x: event.clientX, y: event.clientY });
          }
        }}
      >
        <ReactFlow<CardNode, CardEdge>
          className="canvas-board"
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={connect}
          connectionMode={ConnectionMode.Loose}
          defaultViewport={
            viewport
              ? { x: viewport.x, y: viewport.y, zoom: viewport.zoomPercent / 100 }
              : undefined
          }
          onMoveEnd={(_, next) => saveViewport(next)}
          minZoom={0.1}
          maxZoom={4}
          zoomOnDoubleClick={false}
          deleteKeyCode={["Delete", "Backspace"]}
          onPaneContextMenu={(event) =>
            remember(event, { kind: "pane", x: event.clientX, y: event.clientY })
          }
          onNodeContextMenu={(event, node) =>
            remember(event, { kind: "node", id: node.id })
          }
          onEdgeContextMenu={(event, edge) =>
            remember(event, { kind: "edge", id: edge.id })
          }
          onEdgeDoubleClick={(_, edge) => setLabelled(edge)}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
        {nodes.length === 0 && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            {t("canvas.emptyHint")}
          </p>
        )}
      </ContextMenuTrigger>
      <ContextMenuContent>
        {target.kind === "pane" && (
          <>
            <ContextMenuItem onClick={() => addCard(target)}>
              <StickyNoteIcon />
              {t("canvas.addCard")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => void flow.fitView()}>
              <MaximizeIcon />
              {t("canvas.fitView")}
            </ContextMenuItem>
          </>
        )}
        {targetNode?.data.content.type === "text" && (
          <ContextMenuItem onClick={() => edit(targetNode.id)}>
            <PencilIcon />
            {t("canvas.editCard")}
          </ContextMenuItem>
        )}
        {target.kind === "edge" && (
          <>
            <ContextMenuItem
              onClick={() =>
                setLabelled(edges.find((edge) => edge.id === target.id) ?? null)
              }
            >
              <PencilIcon />
              {t("canvas.editLabel")}
            </ContextMenuItem>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                <ArrowRightIcon />
                {t("canvas.direction")}
              </ContextMenuSubTrigger>
              <ContextMenuSubContent>
                {directions.map(({ key, fromEnd, toEnd }) => (
                  <ContextMenuItem
                    key={key}
                    onClick={() =>
                      changeEdge(target.id, (edge) =>
                        edge.data
                          ? { ...edge, data: { ...edge.data, fromEnd, toEnd } }
                          : edge,
                      )
                    }
                  >
                    {t(key)}
                  </ContextMenuItem>
                ))}
              </ContextMenuSubContent>
            </ContextMenuSub>
          </>
        )}
        {target.kind !== "pane" && (
          <>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                <PaletteIcon />
                {t("canvas.color")}
              </ContextMenuSubTrigger>
              <ContextMenuSubContent>
                <ContextMenuItem onClick={() => recolor(null)}>
                  <span className="size-3 rounded-full border" />
                  {t("canvas.noColor")}
                </ContextMenuItem>
                {canvasColors.map(([preset, value]) => (
                  <ContextMenuItem key={preset} onClick={() => recolor(preset)}>
                    <span
                      className="size-3 rounded-full"
                      style={{ backgroundColor: value }}
                    />
                    {t(`canvas.color${preset}`)}
                  </ContextMenuItem>
                ))}
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuItem
              variant="destructive"
              onClick={() =>
                void flow.deleteElements(
                  target.kind === "node"
                    ? { nodes: [{ id: target.id }] }
                    : { edges: [{ id: target.id }] },
                )
              }
            >
              <Trash2Icon />
              {t("library.delete")}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
      {labelled && (
        <EdgeLabelDialog
          label={typeof labelled.label === "string" ? labelled.label : ""}
          onSave={(label) => changeEdge(labelled.id, (edge) => ({ ...edge, label }))}
          onClose={() => setLabelled(null)}
        />
      )}
    </ContextMenu>
  );
}

/** An editable board of cards and the connections between them. */
export function CanvasView({ canvas }: { canvas: Canvas_Serialize }) {
  return (
    <ReactFlowProvider>
      <Board canvas={canvas} />
    </ReactFlowProvider>
  );
}
