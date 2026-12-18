import type { ShapeKind } from "@notium/ipc";

const stroke = "var(--muted-foreground)";

/** The outline of a shape, stretched to the size of its node. */
export function ShapeFigure({ shape, color }: { shape: ShapeKind; color?: string }) {
  const paint = {
    fill: color ? `color-mix(in oklab, ${color} 10%, transparent)` : "transparent",
    stroke: color ?? stroke,
    strokeWidth: 2,
    vectorEffect: "non-scaling-stroke",
  };
  return (
    <svg
      aria-hidden
      className="absolute inset-0 size-full overflow-visible"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      {shape === "rectangle" && <rect width="100" height="100" rx="4" {...paint} />}
      {shape === "ellipse" && <ellipse cx="50" cy="50" rx="50" ry="50" {...paint} />}
      {shape === "diamond" && <polygon points="50,0 100,50 50,100 0,50" {...paint} />}
    </svg>
  );
}

/** The space between the ends of an arrow and the edges of its node, in pixels. */
export const arrowPadding = 10;

interface ArrowFigureProps {
  width: number;
  height: number;
  reverseX: boolean;
  reverseY: boolean;
}

/** An arrow between two opposite corners of its node. */
export function ArrowFigure({ width, height, reverseX, reverseY }: ArrowFigureProps) {
  const near = arrowPadding;
  const farX = Math.max(width - arrowPadding, near);
  const farY = Math.max(height - arrowPadding, near);
  const [fromX, toX] = reverseX ? [farX, near] : [near, farX];
  const [fromY, toY] = reverseY ? [farY, near] : [near, farY];
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const barb = (turn: number) =>
    `${toX - 12 * Math.cos(angle + turn)},${toY - 12 * Math.sin(angle + turn)}`;

  return (
    <svg aria-hidden className="absolute inset-0 size-full overflow-visible">
      <path
        d={`M${fromX},${fromY} L${toX},${toY} M${barb(0.5)} L${toX},${toY} L${barb(-0.5)}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
