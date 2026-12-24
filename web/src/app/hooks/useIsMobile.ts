"use client";

import { useSyncExternalStore } from "react";

function onResize(notify: () => void) {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
}

/** Right from the first render, except while hydrating a page from the server. */
export function useIsMobile(breakpoint = 768): boolean {
  return useSyncExternalStore(
    onResize,
    () => window.innerWidth < breakpoint,
    () => false,
  );
}
