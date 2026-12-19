import type { Editor } from "@tiptap/core";
import { GripHorizontalIcon, GripVerticalIcon, PlusIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { useTranslation } from "@notium/i18n/react";
import { Button } from "@notium/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@notium/ui/components/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@notium/ui/components/tooltip";

type Chain = ReturnType<Editor["chain"]>;

/** How far outside a table the pointer still counts as being on it, in pixels. */
const reach = 28;

/** The table under the pointer, measured relative to the editor. */
interface Hovered {
  table: HTMLTableElement;
  left: number;
  top: number;
  width: number;
  height: number;
  row: { index: number; middle: number };
  column: { index: number; middle: number };
}

function measure(area: HTMLElement, x: number, y: number): Hovered | null {
  const table = [...area.querySelectorAll("table")].find((candidate) => {
    const box = candidate.getBoundingClientRect();
    return (
      x >= box.left - reach &&
      x <= box.right + reach &&
      y >= box.top - reach &&
      y <= box.bottom + reach
    );
  });
  if (!table) return null;
  const base = area.getBoundingClientRect();
  const box = table.getBoundingClientRect();
  const rows = [...table.rows];
  const cells = [...(rows[0]?.cells ?? [])];
  // The closest row and column, so the margins around the table also count.
  const found = rows.findIndex((row) => y < row.getBoundingClientRect().bottom);
  const row = found < 0 ? rows.length - 1 : found;
  const across = cells.findIndex((cell) => x < cell.getBoundingClientRect().right);
  const column = across < 0 ? cells.length - 1 : across;
  const rowBox = rows[row]?.getBoundingClientRect();
  const cellBox = cells[column]?.getBoundingClientRect();
  if (!rowBox || !cellBox) return null;
  return {
    table,
    left: box.left - base.left,
    top: box.top - base.top,
    // A wide table scrolls, so its controls stay with the visible part.
    width: Math.min(box.right, base.right) - box.left,
    height: box.height,
    row: { index: row, middle: rowBox.top + rowBox.height / 2 - base.top },
    column: { index: column, middle: cellBox.left + cellBox.width / 2 - base.left },
  };
}

interface TableControlsProps {
  editor: Editor;
  /** The positioned element that holds the editor. */
  area: RefObject<HTMLDivElement | null>;
}

/** Adds and removes rows and columns from the edges of the table under the pointer. */
export function TableControls({ editor, area }: TableControlsProps) {
  const t = useTranslation();
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  // An open menu keeps pointing at the row or column it was opened for.
  const locked = useRef(false);

  const refresh = useCallback(() => {
    if (locked.current || !area.current) return;
    setHovered(measure(area.current, pointer.current.x, pointer.current.y));
  }, [area]);

  useEffect(() => {
    // The margins of the note also lead to the controls.
    const page = area.current?.parentElement;
    if (!page) return;
    function move(event: PointerEvent): void {
      pointer.current = { x: event.clientX, y: event.clientY };
      refresh();
    }
    function leave(): void {
      if (!locked.current) setHovered(null);
    }
    // The table is measured again once the editor has redrawn it.
    function redraw(): void {
      window.requestAnimationFrame(refresh);
    }
    page.addEventListener("pointermove", move);
    page.addEventListener("pointerleave", leave);
    editor.on("update", redraw);
    return () => {
      page.removeEventListener("pointermove", move);
      page.removeEventListener("pointerleave", leave);
      editor.off("update", redraw);
    };
  }, [editor, area, refresh]);

  if (!hovered || !editor.isEditable) return null;
  const { table, row, column } = hovered;

  /** Runs a table command with the cursor in one of the table's cells. */
  function run(rowIndex: number, cellIndex: number, apply: (chain: Chain) => Chain) {
    const cell = table.rows[rowIndex]?.cells[cellIndex];
    if (!cell) return;
    const position = editor.view.posAtDOM(cell, 0);
    apply(editor.chain().focus().setTextSelection(position)).run();
  }

  const onRow = (apply: (chain: Chain) => Chain) => () =>
    run(row.index, column.index, apply);

  function menu(
    label: string,
    icon: ReactNode,
    left: number,
    top: number,
    items: ReactNode,
  ) {
    return (
      <DropdownMenu
        onOpenChange={(open) => {
          locked.current = open;
        }}
      >
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label={label}
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2 bg-background text-muted-foreground dark:bg-background"
              style={{ left, top }}
            />
          }
        >
          {icon}
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56">
          {items}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={onRow((chain) => chain.deleteTable())}
          >
            {t("slash.deleteTable")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  function edge(
    at: Hovered,
    label: string,
    side: "right" | "bottom",
    onClick: () => void,
  ) {
    const style =
      side === "bottom"
        ? {
            left: at.left,
            top: at.top + at.height + 4,
            width: at.width,
          }
        : {
            left: at.left + at.width + 4,
            top: at.top,
            height: at.height,
          };
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="secondary"
              aria-label={label}
              className={
                side === "bottom"
                  ? "absolute z-10 h-4 rounded-sm p-0 text-muted-foreground opacity-0 hover:opacity-100 focus-visible:opacity-100"
                  : "absolute z-10 w-4 rounded-sm p-0 text-muted-foreground opacity-0 hover:opacity-100 focus-visible:opacity-100"
              }
              style={style}
              // Keeps the cursor in the note while the button is pressed.
              onMouseDown={(event) => event.preventDefault()}
              onClick={onClick}
            />
          }
        >
          <PlusIcon />
        </TooltipTrigger>
        <TooltipContent side={side}>{label}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <>
      {menu(
        t("table.rowOptions"),
        <GripVerticalIcon />,
        hovered.left,
        row.middle,
        <>
          {/* Markdown takes the first row as the header, so nothing goes above it. */}
          {row.index > 0 && (
            <DropdownMenuItem onClick={onRow((chain) => chain.addRowBefore())}>
              {t("table.insertAbove")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={onRow((chain) => chain.addRowAfter())}>
            {t("slash.addRow")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onRow((chain) => chain.deleteRow())}>
            {t("slash.deleteRow")}
          </DropdownMenuItem>
        </>,
      )}
      {menu(
        t("table.columnOptions"),
        <GripHorizontalIcon />,
        column.middle,
        hovered.top,
        <>
          <DropdownMenuItem onClick={onRow((chain) => chain.addColumnBefore())}>
            {t("table.insertLeft")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onRow((chain) => chain.addColumnAfter())}>
            {t("slash.addColumn")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onRow((chain) => chain.deleteColumn())}>
            {t("slash.deleteColumn")}
          </DropdownMenuItem>
        </>,
      )}
      {edge(hovered, t("table.addRow"), "bottom", () =>
        run(table.rows.length - 1, 0, (chain) => chain.addRowAfter()),
      )}
      {edge(hovered, t("table.addColumn"), "right", () =>
        run(0, (table.rows[0]?.cells.length ?? 1) - 1, (chain) => chain.addColumnAfter()),
      )}
    </>
  );
}
