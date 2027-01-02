import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useSchedule } from "~/context/ScheduleContext";
import { finishSetup } from "./api/schedules";
import { inTab } from "./kept";
import { isPlanPath } from "./open";
import { isUndecided } from "./sections";
import type { Club, Course } from "./types";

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

/** Asks for their courses beside the page with this path. */
export function askForCourses(path: string) {
  adding = path;
  notify();
}

function save(user: string, step: Exclude<SetupStep, "add"> | "done") {
  const isEnd = step === "welcome";
  inTab.set(key(user), isEnd ? "done" : step);
  welcomed = isEnd ? user : "";
  isFilling = isEnd;
  notify();
  if (!isEnd) return;
  setTimeout(() => {
    isFilling = false;
    notify();
  }, FILLING);
}

/** Kept with each entry of the history: its step, or null before someone asked for one, and how many steps are before it. */
type Entry = { step: SetupStep | null; before: number };
const entry = () => (window.history.state as { setup?: Entry } | null)?.setup;
const withEntry = (setup: Entry) => ({ ...(window.history.state as object | null), setup });

/** Back goes to `from`, and not out of the app. */
function remember(from: SetupStep | null, to: SetupStep) {
  const before = entry()?.before ?? 0;
  window.history.replaceState(withEntry({ step: from, before }), "");
  window.history.pushState(withEntry({ step: to, before: before + 1 }), "");
}

/** Where someone goes on who stopped in the middle, maybe on another device: the first step that is not done. */
function firstStep(setup: "first" | "term" | null, courses: Course[], clubs: Club[]) {
  if (setup === "term") {
    const hasClasses = courses.some(({ terms }) => terms.some(({ chosen }) => chosen.length > 0));
    return hasClasses ? null : "term";
  }
  if (!setup) return null;
  if (courses.some(isUndecided)) return "courses";
  // Whoever follows a club has been past the courses, also without one.
  if (clubs.length > 0) return "google";
  return courses.length === 0 ? "courses" : "clubs";
}

/** The step to show, or null for everyone who is not setting up, and a way to another step. */
export function useSetup() {
  const user = useAuth().user?.sub ?? "";
  const pathname = usePathname();
  const { currentScheduleId, setup, courses, clubs } = useSchedule();
  const isAdding = useSyncExternalStore(
    subscribe,
    () => adding === pathname,
    () => false,
  );
  const saved = useSyncExternalStore(
    subscribe,
    () => (user && welcomed === user ? "welcome" : inTab.get(key(user))),
    () => null,
  );
  const first = firstStep(setup, courses, clubs);
  let step: SetupStep | null = STEPS.find((one) => one === (saved ?? first)) ?? null;
  if (saved === "welcome") step = saved;
  // A friend asked a question there, which comes first.
  if (isPlanPath(pathname)) step = null;
  if (isAdding) step = "add";

  const stay = (at: SetupStep | null) => {
    if (at === "add") askForCourses(pathname);
    else if (isAdding) askForCourses("");
    else if (at) save(user, at);
  };
  /** From now on it is this tab that knows the step, also once there are classes. Whoever went on already stays there. */
  const begin = () => {
    if (step && step !== "add" && !inTab.get(key(user))) save(user, step);
  };
  const go = (next: SetupStep | "done") => {
    const isEnd = next === "welcome" || next === "done";
    if (!isEnd) {
      remember(step, next);
      return stay(next);
    }
    const steps = entry()?.before ?? 0;
    // It is over, so Back is not for its steps any more.
    if (steps > 0) window.history.go(-steps);
    if (isAdding) return askForCourses("");
    save(user, next);
    if (!currentScheduleId) return;
    finishSetup(currentScheduleId).catch((error: unknown) => {
      // They are asked again the next time.
      console.error("Failed to save that setup is done", error);
    });
  };
  /** To the one before, as with the Back of the browser. After the trip to Google that is another page. */
  const back = (to: SetupStep) => {
    if (entry()?.before) window.history.back();
    else stay(to);
  };
  return { step, begin, go, stay, back };
}

/** Follows the browser back and forth while a step is shown. */
export function useBackInSetup(stay: (at: SetupStep | null) => void) {
  const latest = useRef(stay);
  useEffect(() => {
    latest.current = stay;
  });
  // The same listener all along: Next draws the page again in its own, and one that is added or removed by that is not called.
  useEffect(() => {
    const onBack = () => {
      const at = entry();
      if (at) latest.current(at.step);
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);
}

/** Whether the week of someone who just finished is filling in. */
export const useIsFilling = () =>
  useSyncExternalStore(
    subscribe,
    () => isFilling,
    () => false,
  );
