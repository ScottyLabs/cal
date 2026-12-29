import { useSyncExternalStore } from "react";
import { keyOf, type Session } from "../utils/session";

// Not in a context: the mouse goes over a list faster than a week is drawn, and only what it points at looks different.
const NOTHING: string[] = [];
let pointed = NOTHING;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Highlights these on the calendar, or nothing. */
export function point(...sessions: Session[]) {
  if (sessions.length === 0 && pointed === NOTHING) return;
  pointed = sessions.length > 0 ? sessions.map(keyOf) : NOTHING;
  listeners.forEach((listener) => listener());
}

/** The keys of what is pointed at in a list. */
export const usePointed = () =>
  useSyncExternalStore(
    subscribe,
    () => pointed,
    () => NOTHING,
  );

/** Whether one of these is. */
export const useIsPointed = (sessions: Session[]) =>
  useSyncExternalStore(
    subscribe,
    () => pointed !== NOTHING && sessions.some((session) => pointed.includes(keyOf(session))),
    () => false,
  );
