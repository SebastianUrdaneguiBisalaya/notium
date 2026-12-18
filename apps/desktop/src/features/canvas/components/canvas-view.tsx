import { useNavigate } from "@tanstack/react-router";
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
  BoldIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileTextIcon,
  FrameIcon,
  ItalicIcon,
  LinkIcon,
  MaximizeIcon,
  PaletteIcon,
  PaperclipIcon,
  PencilIcon,
  SquareDashedIcon,
  StickyNoteIcon,
  Trash2Icon,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { DragEvent, MouseEvent } from "react";
import { useTranslation } from "@notium/i18n/react";
import type { Canvas_Serialize } from "@notium/ipc";
import { openLink } from "@notium/ipc/platform";
import {
  attachContentOptions,
  attachFileOptions,
  canvasesQueryOptions,
  convertCardOptions,
  documentsQueryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@notium/query";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@notium/ui/components/context-menu";
import { toast } from "@notium/ui/components/toast";
import { appHotkeys } from "../../../lib/hotkeys";
import { libraryTransport } from "../../../lib/transport";
import { tabRoute } from "../../tabs/route";
import { useTabs } from "../../tabs/store";
import { canvasColors, fromFlow, hasText, styleEdge, toFlow } from "../content";
import type { CardEdge, CardNode } from "../content";
import { CanvasWorkspace, libraryDragType } from "../context";
import { useCanvasEditing } from "../editing";
import { formatField, toggleFormat } from "../formatting";
import type { Format } from "../formatting";
import { useCanvasAutosave } from "../use-canvas-autosave";
import { ArrowOverlay } from "./arrow-overlay";
import type { Point } from "./arrow-overlay";
import { CanvasToolbar } from "./canvas-toolbar";
import type { CanvasTool } from "./canvas-toolbar";
import { CardNodeView } from "./card-node";
import { arrowPadding } from "./figures";
import { ItemPicker } from "./item-picker";
import { TextDialog } from "./text-dialog";
import "@xyflow/react/dist/style.css";

const nodeTypes = { card: CardNodeView };

/** What was right clicked. */
type Target =
  | { kind: "pane"; x: number; y: number }
  | { kind: "node" | "edge"; id: string };

const sizes = {
  text: [240, 120],
  note: [320, 220],
  canvas: [240, 60],
  attachment: [320, 240],
  link: [280, 60],
  group: [480, 320],
  freeText: [240, 60],
  shape: [160, 160],
  arrow: [180, 20],
} as const;

type CardContent = CardNode["data"]["content"];

type Dialog =
  | { kind: "note" | "canvas" | "link"; x: number; y: number }
  | { kind: "edge"; edge: CardEdge }
  | { kind: "label" | "url" | "convert"; node: CardNode };

function isDraggedItem(
  value: unknown,
): value is { workspaceId: string; kind: string; id: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "workspaceId" in value &&
    "kind" in value &&
    "id" in value &&
    typeof value.kind === "string" &&
    typeof value.id === "string"
  );
}

function withScheme(url: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
}

/** A title suggestion for a card turned into a note. */
function firstLine(text: string): string {
  return (text.trim().split("\n")[0] ?? "").replace(/^#+\s*/, "").slice(0, 80);
}

const directions = [
  { key: "canvas.directionNone", fromEnd: "none", toEnd: "none" },
  { key: "canvas.directionForward", fromEnd: "none", toEnd: "arrow" },
  { key: "canvas.directionBoth", fromEnd: "arrow", toEnd: "arrow" },
] as const;

function Board({ canvas }: { canvas: Canvas_Serialize }) {
  const t = useTranslation();
  const flow = useReactFlow<CardNode, CardEdge>();
  const [initial] = useState(() => toFlow(canvas.content, canvas.unavailableNodeIds));
  const [nodes, setNodes, onNodesChange] = useNodesState<CardNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<CardEdge>(initial.edges);
  const [target, setTarget] = useState<Target>({ kind: "pane", x: 0, y: 0 });
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const carried = useRef(new Map<string, { x: number; y: number }>());
  const edit = useCanvasEditing((state) => state.edit);
  const board = useRef<HTMLDivElement>(null);
  const pointer = useRef<Point | null>(null);
  const [drawing, setDrawing] = useState(false);
  const { workspaceId, id: canvasId } = canvas.summary;
  const content = useMemo(() => fromFlow(nodes, edges), [nodes, edges]);
  useCanvasAutosave(workspaceId, canvasId, content);
  const client = useQueryClient();
  const navigate = useNavigate();
  const openDocument = useTabs((state) => state.openDocument);
  const notes = useQuery(documentsQueryOptions(libraryTransport, workspaceId));
  const canvases = useQuery(canvasesQueryOptions(libraryTransport, workspaceId));
  const attachFile = useMutation(attachFileOptions(libraryTransport));
  const attachContent = useMutation(attachContentOptions(libraryTransport));
  const conversion = useMutation(convertCardOptions(libraryTransport, client));

  /** Places a card with its top left corner at a point of the screen. */
  function add(card: CardContent, screen: { x: number; y: number }): string {
    const id = crypto.randomUUID();
    const position = flow.screenToFlowPosition(screen);
    const [width, height] = sizes[card.type];
    const node: CardNode = {
      id,
      type: "card",
      position,
      width,
      height,
      zIndex: card.type === "group" ? -1 : 0,
      data: { content: card, color: null },
    };
    setNodes((current) => [...current, node]);
    return id;
  }

  function addCard(screen: { x: number; y: number }): void {
    edit(add({ type: "text", text: "" }, screen));
  }

  /** Adds one card per file, each a little further down. */
  function addFiles(files: File[], screen: { x: number; y: number }): void {
    files.forEach((file, index) => {
      attachContent.mutate(
        { workspaceId, file },
        {
          onSuccess: (attachment) =>
            add(
              { type: "attachment", attachmentId: attachment.id },
              { x: screen.x + index * 24, y: screen.y + index * 24 },
            ),
        },
      );
    });
  }

  function drop(event: DragEvent): void {
    const screen = { x: event.clientX, y: event.clientY };
    if (event.dataTransfer.files.length > 0) {
      event.preventDefault();
      addFiles([...event.dataTransfer.files], screen);
      return;
    }
    const data = event.dataTransfer.getData(libraryDragType);
    if (!data) return;
    event.preventDefault();
    const item: unknown = JSON.parse(data);
    if (!isDraggedItem(item) || item.workspaceId !== workspaceId) return;
    if (item.kind === "document")
      add({ type: "note", noteId: item.id, subpath: null }, screen);
    if (item.kind === "canvas" && item.id !== canvasId) {
      add({ type: "canvas", canvasId: item.id }, screen);
    }
  }

  function pickFileCard(screen: { x: number; y: number }): void {
    attachFile.mutate(workspaceId, {
      onSuccess: (attachment) => {
        if (attachment) {
          add({ type: "attachment", attachmentId: attachment.id }, screen);
        }
      },
    });
  }

  function openExternal(url: string): void {
    openLink(url).catch(() =>
      toast.add({ type: "error", title: t("canvas.linkFailed") }),
    );
  }

  function open(card: CardContent): void {
    if (card.type === "link") openExternal(card.url);
    if (card.type !== "note" && card.type !== "canvas") return;
    const tab =
      card.type === "note"
        ? { documentId: card.noteId, workspaceId }
        : { kind: "canvas" as const, documentId: card.canvasId, workspaceId };
    openDocument(tab);
    void navigate(tabRoute(tab));
  }

  /** A group takes along the cards inside it, as in other JSON Canvas apps. */
  function carry(group: CardNode): void {
    carried.current.clear();
    if (group.data.content.type !== "group") return;
    const { x, y } = group.position;
    for (const node of nodes) {
      const dx = node.position.x - x;
      const dy = node.position.y - y;
      const inside =
        dx >= 0 &&
        dy >= 0 &&
        dx + (node.width ?? 0) <= (group.width ?? 0) &&
        dy + (node.height ?? 0) <= (group.height ?? 0);
      if (node.id !== group.id && !node.selected && inside) {
        carried.current.set(node.id, { x: dx, y: dy });
      }
    }
  }

  function moveCarried(group: CardNode): void {
    if (carried.current.size === 0) return;
    setNodes((current) =>
      current.map((node) => {
        const offset = carried.current.get(node.id);
        return offset
          ? Object.assign({}, node, {
              position: {
                x: group.position.x + offset.x,
                y: group.position.y + offset.y,
              },
            })
          : node;
      }),
    );
  }

  function convert(node: CardNode, title: string): void {
    conversion.mutate(
      { workspaceId, canvasId, nodeId: node.id, content, title },
      {
        onSuccess: ({ document }) =>
          flow.updateNodeData(node.id, {
            content: { type: "note", noteId: document.summary.id, subpath: null },
          }),
      },
    );
  }

  /** Makes the whole text of a node bold or italic, or undoes it. */
  function format(node: CardNode, style: Format): void {
    const card = node.data.content;
    if (!hasText(card) || !card.text.trim()) return;
    const { text } = toggleFormat(card.text, 0, 0, style);
    flow.updateNodeData(node.id, { content: { ...card, text } });
  }

  /** Where an element goes to be centered on the pointer, or else on the canvas. */
  function spot(type: CardContent["type"]): Point | undefined {
    const area = board.current?.getBoundingClientRect();
    if (!area) return undefined;
    const at = pointer.current ?? {
      x: area.x + area.width / 2,
      y: area.y + area.height / 2,
    };
    const [width, height] = sizes[type];
    const zoom = flow.getZoom();
    return { x: at.x - (width * zoom) / 2, y: at.y - (height * zoom) / 2 };
  }

  function place(card: CardContent): string | undefined {
    const screen = spot(card.type);
    return screen && add(card, screen);
  }

  function pick(tool: CanvasTool): void {
    setDrawing(tool === "arrow" && !drawing);
    if (tool === "text" || tool === "card") {
      const type = tool === "text" ? "freeText" : "text";
      const id = place({ type, text: "" });
      if (id) edit(id);
    } else if (tool === "file") {
      const screen = spot("attachment");
      if (screen) pickFileCard(screen);
    } else if (tool !== "arrow") {
      place({ type: "shape", shape: tool, text: "" });
    }
  }

  function drawArrow(from: Point, to: Point): void {
    setDrawing(false);
    const start = flow.screenToFlowPosition(from);
    let end = flow.screenToFlowPosition(to);
    // A click without a drag still leaves an arrow, pointing right.
    if (Math.hypot(end.x - start.x, end.y - start.y) < 8) {
      end = { x: start.x + 160, y: start.y };
    }
    const node: CardNode = {
      id: crypto.randomUUID(),
      type: "card",
      position: {
        x: Math.min(start.x, end.x) - arrowPadding,
        y: Math.min(start.y, end.y) - arrowPadding,
      },
      width: Math.abs(end.x - start.x) + arrowPadding * 2,
      height: Math.abs(end.y - start.y) + arrowPadding * 2,
      data: {
        content: { type: "arrow", reverseX: end.x < start.x, reverseY: end.y < start.y },
        color: null,
      },
    };
    setNodes((current) => [...current, node]);
  }

  // Single letters must not add elements behind an open dialog or menu.
  const enabled = () =>
    dialog === null && !document.querySelector('[role="dialog"], [role="menu"]');
  const option = (tool: CanvasTool) => ({ label: t(`canvas.${tool}`), enabled });
  useHotkeys(appHotkeys.addCanvasCard, () => pick("card"), { enabled });
  useHotkeys(appHotkeys.canvasText, () => pick("text"), option("text"));
  useHotkeys(appHotkeys.canvasCard, () => pick("card"), option("card"));
  useHotkeys(appHotkeys.canvasSquare, () => pick("rectangle"), option("rectangle"));
  useHotkeys(appHotkeys.canvasCircle, () => pick("ellipse"), option("ellipse"));
  useHotkeys(appHotkeys.canvasDiamond, () => pick("diamond"), option("diamond"));
  useHotkeys(appHotkeys.canvasArrow, () => pick("arrow"), option("arrow"));
  useHotkeys(appHotkeys.canvasFile, () => pick("file"), option("file"));
  useHotkeys("escape", () => setDrawing(false), { enabled: drawing });

  /** The card editor that is being typed in, if any. */
  function typing(): HTMLTextAreaElement | null {
    const field = document.activeElement;
    return field instanceof HTMLTextAreaElement && board.current?.contains(field)
      ? field
      : null;
  }

  function selectedText(): CardNode[] {
    return nodes.filter((node) => node.selected && hasText(node.data.content));
  }

  function formatText(event: KeyboardEvent, style: Format): void {
    // The sidebar listens for the same keys and must not get them.
    event.stopPropagation();
    const field = typing();
    if (field) formatField(field, style);
    else for (const node of selectedText()) format(node, style);
  }

  // While there is text to format, these win over the sidebar shortcut.
  const formatting = {
    priority: 1,
    ignoreInputs: false,
    enabled: () => enabled() && (typing() !== null || selectedText().length > 0),
  };
  useHotkeys("mod+b", (event) => formatText(event, "bold"), formatting);
  useHotkeys("mod+i", (event) => formatText(event, "italic"), formatting);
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
        render={<div ref={board} className="relative size-full" />}
        onPointerMove={(event) => {
          // Over the toolbar, new elements go to the middle instead.
          const toolbar =
            event.target instanceof Element && event.target.closest('[role="toolbar"]');
          pointer.current = toolbar ? null : { x: event.clientX, y: event.clientY };
        }}
        onPointerLeave={() => {
          pointer.current = null;
        }}
        onDragOver={(event) => {
          const { types } = event.dataTransfer;
          if (types.includes(libraryDragType) || types.includes("Files")) {
            event.preventDefault();
          }
        }}
        onDrop={drop}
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
          onEdgeDoubleClick={(_, edge) => setDialog({ kind: "edge", edge })}
          onNodeDoubleClick={(_, node) => open(node.data.content)}
          onNodeDragStart={(_, node) => carry(node)}
          onNodeDrag={(_, node) => moveCarried(node)}
          elevateNodesOnSelect={false}
          proOptions={{ hideAttribution: true }}
        >
          <Background size={1.5} />
          <Controls showInteractive={false} />
        </ReactFlow>
        {drawing && <ArrowOverlay onDraw={drawArrow} />}
        <CanvasToolbar drawing={drawing} onPick={pick} />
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
            <ContextMenuItem onClick={() => setDialog({ ...target, kind: "note" })}>
              <FileTextIcon />
              {t("canvas.addNote")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => pickFileCard(target)}>
              <PaperclipIcon />
              {t("canvas.addFile")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => setDialog({ ...target, kind: "link" })}>
              <LinkIcon />
              {t("canvas.addLink")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => setDialog({ ...target, kind: "canvas" })}>
              <FrameIcon />
              {t("canvas.addCanvas")}
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() =>
                add(
                  {
                    type: "group",
                    label: null,
                    background: null,
                    backgroundStyle: null,
                  },
                  target,
                )
              }
            >
              <SquareDashedIcon />
              {t("canvas.addGroup")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => void flow.fitView()}>
              <MaximizeIcon />
              {t("canvas.fitView")}
            </ContextMenuItem>
          </>
        )}
        {targetNode && hasText(targetNode.data.content) && (
          <>
            <ContextMenuItem onClick={() => edit(targetNode.id)}>
              <PencilIcon />
              {t("canvas.editCard")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => format(targetNode, "bold")}>
              <BoldIcon />
              {t("canvas.bold")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => format(targetNode, "italic")}>
              <ItalicIcon />
              {t("canvas.italic")}
            </ContextMenuItem>
          </>
        )}
        {targetNode?.data.content.type === "text" && (
          <>
            <ContextMenuItem
              onClick={() => setDialog({ kind: "convert", node: targetNode })}
            >
              <FileTextIcon />
              {t("canvas.convert")}
            </ContextMenuItem>
          </>
        )}
        {(targetNode?.data.content.type === "note" ||
          targetNode?.data.content.type === "canvas") && (
          <ContextMenuItem onClick={() => open(targetNode.data.content)}>
            <ExternalLinkIcon />
            {t("canvas.open")}
          </ContextMenuItem>
        )}
        {targetNode?.data.content.type === "link" && (
          <>
            <ContextMenuItem onClick={() => open(targetNode.data.content)}>
              <ExternalLinkIcon />
              {t("canvas.open")}
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() => {
                const link = targetNode.data.content;
                if (link.type === "link") {
                  void navigator.clipboard.writeText(link.url);
                }
              }}
            >
              <CopyIcon />
              {t("canvas.copyLink")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => setDialog({ kind: "url", node: targetNode })}>
              <PencilIcon />
              {t("canvas.editLink")}
            </ContextMenuItem>
          </>
        )}
        {targetNode?.data.content.type === "group" && (
          <ContextMenuItem onClick={() => setDialog({ kind: "label", node: targetNode })}>
            <PencilIcon />
            {t("canvas.editLabel")}
          </ContextMenuItem>
        )}
        {target.kind === "edge" && (
          <>
            <ContextMenuItem
              onClick={() => {
                const edge = edges.find((candidate) => candidate.id === target.id);
                if (edge) setDialog({ kind: "edge", edge });
              }}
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
      {(dialog?.kind === "note" || dialog?.kind === "canvas") && (
        <ItemPicker
          title={t(dialog.kind === "note" ? "canvas.addNote" : "canvas.addCanvas")}
          items={
            (dialog.kind === "note"
              ? notes.data
              : canvases.data?.filter((item) => item.id !== canvasId)) ?? []
          }
          onPick={(id) =>
            add(
              dialog.kind === "note"
                ? { type: "note", noteId: id, subpath: null }
                : { type: "canvas", canvasId: id },
              dialog,
            )
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "link" && (
        <TextDialog
          title={t("canvas.addLink")}
          label={t("canvas.url")}
          value=""
          onSave={(url) => add({ type: "link", url: withScheme(url) }, dialog)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "url" && dialog.node.data.content.type === "link" && (
        <TextDialog
          title={t("canvas.editLink")}
          label={t("canvas.url")}
          value={dialog.node.data.content.url}
          onSave={(url) =>
            flow.updateNodeData(dialog.node.id, {
              content: { type: "link", url: withScheme(url) },
            })
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "label" && dialog.node.data.content.type === "group" && (
        <TextDialog
          title={t("canvas.editLabel")}
          label={t("canvas.label")}
          value={dialog.node.data.content.label ?? ""}
          optional
          onSave={(label) => {
            const group = dialog.node.data.content;
            if (group.type !== "group") return;
            flow.updateNodeData(dialog.node.id, {
              content: { ...group, label: label || null },
            });
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "convert" && dialog.node.data.content.type === "text" && (
        <TextDialog
          title={t("canvas.convert")}
          label={t("library.documentName")}
          value={firstLine(dialog.node.data.content.text)}
          onSave={(title) => convert(dialog.node, title)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "edge" && (
        <TextDialog
          title={t("canvas.editLabel")}
          label={t("canvas.label")}
          value={typeof dialog.edge.label === "string" ? dialog.edge.label : ""}
          optional
          onSave={(label) => changeEdge(dialog.edge.id, (edge) => ({ ...edge, label }))}
          onClose={() => setDialog(null)}
        />
      )}
    </ContextMenu>
  );
}

/** An editable board of cards and the connections between them. */
export function CanvasView({ canvas }: { canvas: Canvas_Serialize }) {
  return (
    <ReactFlowProvider>
      <CanvasWorkspace value={canvas.summary.workspaceId}>
        <Board canvas={canvas} />
      </CanvasWorkspace>
    </ReactFlowProvider>
  );
}
