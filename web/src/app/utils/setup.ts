import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useSchedule } from "~/context/ScheduleContext";
import { finishSetup } from "./api/schedules";
import { isPlanPath } from "./open";

/** "term" is for someone who comes back in a new semester, and only has to add courses. */
const STEPS = ["courses", "clubs", "google", "term"] as const;
/** "add" is for someone who asked for it, beside the page they are on. */
export type Question = (typeof STEPS)[number] | "add";
/** "welcome" is its end. */
export type SetupStep = Question | "welcome";

// The account knows whether to ask. Where they are in it is only for this tab, so that it survives the trip to Google. "done" keeps it from coming back while that is saved.
const key = (user: string) => `setup:${user}`;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** The path of the page beside which they add courses. */
let adding = "";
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

function add(path: string) {
  adding = path;
  notify();
}

function save(user: string, step: Exclude<SetupStep, "add"> | "done") {
  const isEnd = step === "welcome";
  sessionStorage.setItem(key(user), isEnd ? "done" : step);
  welcomed = isEnd ? user : "";
  isFilling = isEnd;
  notify();
  if (!isEnd) return;
  setTimeout(() => {
    isFilling = false;
    notify();
  }, FILLING);
}

/** The step to show, or null for everyone who is not setting up, and a way to another step. */
export function useSetup() {
  const user = useAuth().user?.sub ?? "";
  const pathname = usePathname();
  const { currentScheduleId, setup } = useSchedule();
  const isAdding = useSyncExternalStore(
    subscribe,
    () => adding === pathname,
    () => false,
  );
  const saved = useSyncExternalStore(
    subscribe,
    () => (user && welcomed === user ? "welcome" : sessionStorage.getItem(key(user))),
    () => null,
  );
  const first = setup && (setup === "first" ? "courses" : "term");
  let step: SetupStep | null = STEPS.find((one) => one === (saved ?? first)) ?? null;
  if (saved === "welcome") step = saved;
  // A friend asked a question there, which comes first.
  if (isPlanPath(pathname)) step = null;
  if (isAdding) step = "add";

  const go = (next: SetupStep | "done") => {
    if (next === "add") return add(pathname);
    if (isAdding) return add("");
    save(user, next);
    if ((next !== "welcome" && next !== "done") || !currentScheduleId) return;
    finishSetup(currentScheduleId).catch((error: unknown) => {
      // They are asked again the next time.
      console.error("Failed to save that setup is done", error);
    });
  };
  return { step, go };
}

/** Whether the week of someone who just finished is filling in. */
export const useIsFilling = () =>
  useSyncExternalStore(
    subscribe,
    () => isFilling,
    () => false,
  );
