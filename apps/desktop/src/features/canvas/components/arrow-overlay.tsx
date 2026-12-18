import { useState } from "react";
import type { PointerEvent } from "react";

export interface Point {
  x: number;
  y: number;
}

function point(event: PointerEvent): Point {
  return { x: event.clientX, y: event.clientY };
}

/** Covers the canvas while an arrow is drawn, from where the drag starts to its end. */
export function ArrowOverlay({ onDraw }: { onDraw(from: Point, to: Point): void }) {
  const [line, setLine] = useState<{ from: Point; to: Point; origin: Point } | null>(
    null,
  );
  return (
    <svg
      aria-hidden
      className="absolute inset-0 z-[5] size-full cursor-crosshair touch-none"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const { left, top } = event.currentTarget.getBoundingClientRect();
        const from = point(event);
        setLine({ from, to: from, origin: { x: left, y: top } });
      }}
      onPointerMove={(event) => {
        if (line) setLine({ ...line, to: point(event) });
      }}
      onPointerUp={(event) => {
        if (line) onDraw(line.from, point(event));
        setLine(null);
      }}
    >
      {line && (
        <line
          x1={line.from.x - line.origin.x}
          y1={line.from.y - line.origin.y}
          x2={line.to.x - line.origin.x}
          y2={line.to.y - line.origin.y}
          stroke="var(--muted-foreground)"
          strokeWidth={2}
        />
      )}
    </svg>
  );
}
