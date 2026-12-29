"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { leave } from "../utils/leaving";
import { fromParam, isWidePath, type Open, pathOf, toParam } from "../utils/open";
import { travel } from "../utils/travel";

const PARAM = "open";

/** How many times something was opened since the panel was closed, kept with each entry of the history. */
const depth = () => Number((window.history.state as { depth?: number } | null)?.depth ?? 0);

let opener: HTMLElement | null = null;
/** Where the keyboard was when the first thing was opened. That can be gone by the time the panel is there. */
export const openedFrom = () => opener;

function urlWith(param: string | null) {
  const url = new URL(window.location.href);
  if (param) url.searchParams.set(PARAM, param);
  else url.searchParams.delete(PARAM);
  return url;
}

/**
 * What is open beside the page, kept in the address: a reload keeps it, Back closes it, and a link to it can be sent.
 * A wide page has no panel, so `show` goes to the page of what it is given. Only managing a course or club opens beside its page.
 */
export function useOpen() {
  const param = useSearchParams().get(PARAM);
  const pathname = usePathname();
  const { isSignedIn } = useAuth();
  const router = useRouter();
  const open = useMemo(() => fromParam(param), [param]);

  const show = useCallback(
    (next: Open) => {
      const go = () => {
        // A single class has no page, and is on the calendar.
        const path = next.kind === "course" && next.event ? undefined : pathOf(next);
        // Without signing in there is no panel either.
        if (!isSignedIn || (next.kind !== "manage" && isWidePath(window.location.pathname))) {
          if (path) router.push(path);
          else router.push(`/?${PARAM}=${toParam(next)}`);
          return;
        }
        const wanted = toParam(next);
        const current = new URL(window.location.href).searchParams.get(PARAM);
        if (current === wanted) return;
        // After an address that had something open there is no step without it to go back to.
        const steps = depth() === 0 && current !== null ? 0 : depth() + 1;
        if (current === null) opener = document.activeElement as HTMLElement | null;
        travel(() => window.history.pushState({ depth: steps }, "", urlWith(wanted)));
      };
      if (next.kind === "draft") go();
      else leave(go);
    },
    [router, isSignedIn],
  );

  /** Says it another way, without a step to go back over: another date of the same event. */
  const replace = useCallback((next: Open) => {
    window.history.replaceState({ depth: depth() }, "", urlWith(toParam(next)));
  }, []);

  /** Back to before anything was open, or without it when the address was opened like this. */
  const close = useCallback(
    () =>
      leave(() => {
        if (depth() > 0) window.history.go(-depth());
        else window.history.replaceState(null, "", urlWith(null));
      }),
    [],
  );

  const isWide = open?.kind !== "manage" && isWidePath(pathname);
  return { open, isWide, show, replace, close };
}
