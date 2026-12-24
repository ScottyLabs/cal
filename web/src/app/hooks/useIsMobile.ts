"use client";

import { useSyncExternalStore } from "react";

function onResize(notify: () => void) {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
}

/** Narrower than this, the day is not always beside the page, and what is open lies over it. As in frame.css. */
export const useHasPanel = () => !useIsMobile(1100);

/** Right from the first render, except while hydrating a page from the server. */
export function useIsMobile(breakpoint = 768): boolean {
  return useSyncExternalStore(
    onResize,
    () => window.innerWidth < breakpoint,
    () => false,
  );
}
