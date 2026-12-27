import { useSyncExternalStore } from "react";
import { useAuth } from "~/context/AuthContext";

/** "term" is for someone who comes back in a new semester, and only has to add courses. */
const STEPS = ["courses", "clubs", "google", "term"] as const;
type Question = (typeof STEPS)[number];
/** "welcome" is its end. */
export type SetupStep = Question | "welcome";

// Where each person of this browser is in their setup, so that it survives the trip to Google. "done" keeps it from coming back.
const key = (user: string) => `setup:${user}`;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Who is being welcomed. That is once, so a reload ends it. */
let welcomed = "";
let isFilling = false;
/** Until the last block of the week is there, see `.fills-in`. */
const FILLING = 2000;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function setSetupStep(user: string, step: SetupStep | "done") {
  const isEnd = step === "welcome";
  localStorage.setItem(key(user), isEnd ? "done" : step);
  welcomed = isEnd ? user : "";
  isFilling = isEnd;
  notify();
  if (!isEnd) return;
  setTimeout(() => {
    isFilling = false;
    notify();
  }, FILLING);
}

/** The step to show, or null for everyone who is not setting up. */
export function useSetupStep(): SetupStep | null {
  const user = useAuth().user?.sub ?? "";
  const saved = useSyncExternalStore(
    subscribe,
    () => (user && welcomed === user ? "welcome" : localStorage.getItem(key(user))),
    () => null,
  );
  if (saved === "welcome") return saved;
  return STEPS.find((step) => step === saved) ?? null;
}

/** Whether the week of someone who just finished is filling in. */
export const useIsFilling = () =>
  useSyncExternalStore(
    subscribe,
    () => isFilling,
    () => false,
  );
