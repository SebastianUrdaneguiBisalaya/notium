import { useRef, useState } from "react";

const none = "none";

/**
 * Keeps a command list from selecting an item on its own: cmdk scrolls the
 * selected one into view when it mounts, which moves the whole page.
 */
export function useQuietSelection() {
  const [value, setValue] = useState(none);
  const used = useRef(false);
  const use = () => {
    used.current = true;
  };
  return {
    /** Whether the visitor has not chosen anything yet. */
    untouched: value === none,
    props: {
      value,
      onValueChange: (next: string) => {
        if (used.current) setValue(next);
      },
      onPointerMoveCapture: use,
      onKeyDownCapture: use,
    },
  };
}
