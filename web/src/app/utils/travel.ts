import { flushSync } from "react-dom";

/** Lets what has the same `view-transition-name` before and after `change` move there. */
export function travel(change: () => void) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    change();
    return;
  }
  document.startViewTransition(() => flushSync(change));
}
