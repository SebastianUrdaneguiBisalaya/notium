import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

/** Mounts heavy content only once it is about to be seen. */
export function LazyMount({ children }: { children: ReactNode }) {
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: "400px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={holder} className="relative size-full">
      {near && children}
    </div>
  );
}
