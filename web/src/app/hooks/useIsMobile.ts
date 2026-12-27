"use client";

import { createContext, useContext, useSyncExternalStore } from "react";

function onResize(notify: () => void) {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
}

/** Narrower than this, the day is not always beside the page, and what is open lies over it. As in frame.css. */
export const useHasPanel = () => !useIsMobile(1100);

/** What the browser said it is when it asked for the page. The server knows no more than that. */
export const IsPhone = createContext(false);

/** Right from the first render. While hydrating a page from the server it is what that took it for. */
export function useIsMobile(breakpoint = 768): boolean {
  const isPhone = useContext(IsPhone);
  return useSyncExternalStore(
    onResize,
    () => window.innerWidth < breakpoint,
    () => isPhone,
  );
}
