"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { campusNow } from "../utils/clock";
import { dayKey } from "../utils/days";

/** Every half minute, and at once when someone comes back to the page: timers rest in a tab that is not in view and while a laptop sleeps. */
function onTick(notify: () => void) {
  const timer = setInterval(notify, 30_000);
  document.addEventListener("visibilitychange", notify);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", notify);
  };
}

/** The time, always new. */
export function useNow() {
  const [now, setNow] = useState(campusNow);
  useEffect(() => onTick(() => setNow(campusNow())), []);
  return now;
}

const today = () => dayKey(campusNow());

/** The day it is, YYYY-MM-DD, also in a tab that is left open overnight. */
export const useToday = () => useSyncExternalStore(onTick, today, today);

/** Calls `onNewDay` when the day changes while the page is open. */
export function useNewDay(onNewDay: (today: string, before: string) => void) {
  const day = useToday();
  const last = useRef(day);
  useEffect(() => {
    const before = last.current;
    last.current = day;
    if (before !== day) onNewDay(day, before);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only when the day changes
  }, [day]);
}
