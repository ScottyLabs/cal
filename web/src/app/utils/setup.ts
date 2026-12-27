import { useSyncExternalStore } from "react";
import { useAuth } from "~/context/AuthContext";

/** "term" is for someone who comes back in a new semester, and only has to add courses. */
const STEPS = ["courses", "clubs", "google", "term"] as const;
export type SetupStep = (typeof STEPS)[number];

// Where each person of this browser is in their setup, so that it survives the trip to Google. "done" keeps it from coming back.
const key = (user: string) => `setup:${user}`;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function setSetupStep(user: string, step: SetupStep | "done") {
  localStorage.setItem(key(user), step);
  listeners.forEach((listener) => listener());
}

/** The step to show, or null for everyone who is not setting up. */
export function useSetupStep(): SetupStep | null {
  const user = useAuth().user?.sub ?? "";
  const saved = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key(user)),
    () => null,
  );
  return STEPS.find((step) => step === saved) ?? null;
}
