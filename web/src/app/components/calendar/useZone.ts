import { useMemo } from "react";
import { clockName } from "../../utils/clock";
import { dayKey, fromKey } from "../../utils/days";
import type { Session } from "../../utils/session";

/** The name of our clock, when the person is on another one, or something they see is. */
export function useZone(sessions: Session[], day: Date) {
  const key = dayKey(day);
  return useMemo(() => {
    const date = fromKey(key);
    return clockName(date, ...new Set(sessions.map(({ timezone }) => timezone)));
  }, [sessions, key]);
}
