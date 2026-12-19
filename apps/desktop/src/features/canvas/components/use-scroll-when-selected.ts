import { useCallback } from "react";

/**
 * WebKit draws a scroll container once and stretches it as the canvas zooms, which
 * blurs its text. A box therefore only scrolls while its card is selected and the
 * text does not fit.
 */
export function useScrollWhenSelected(selected: boolean) {
  return useCallback(
    (box: HTMLDivElement | null) => {
      if (!box) return;
      const scroll = selected && box.scrollHeight > box.clientHeight;
      box.style.overflow = scroll ? "auto" : "";
    },
    [selected],
  );
}
