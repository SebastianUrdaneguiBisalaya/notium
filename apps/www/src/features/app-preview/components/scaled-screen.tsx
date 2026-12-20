import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

/** Logical window sizes: a desktop screen, and a narrow window for phones. */
const desktop = { width: 1280, height: 800 };
const narrow = { width: 480, height: 640 };

/** Lays the app out at a desktop size and shrinks it to fit, keeping the proportions. */
export function ScaledScreen({
  children,
}: {
  children: (compact: boolean, scale: number) => ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry?.contentRect.width ?? 0),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const compact = width > 0 && width < 640;
  const screen = compact ? narrow : desktop;
  const scale = width / screen.width;

  return (
    <div
      ref={frame}
      className="relative overflow-hidden"
      style={{ aspectRatio: `${screen.width} / ${screen.height}` }}
    >
      {width > 0 && (
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{ ...screen, transform: `scale(${scale})` }}
        >
          {children(compact, scale)}
        </div>
      )}
    </div>
  );
}
