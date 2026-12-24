import { useMemo } from "react";
import { zoneName } from "../../utils/dateService";
import { dayKey, fromKey } from "../../utils/days";
import type { Session } from "../../utils/session";

/** The name of the person's timezone, when something they see is in another one. */
export function useZone(sessions: Session[], day: Date) {
  const key = dayKey(day);
  return useMemo(() => {
    const date = fromKey(key);
    const mine = zoneName(date);
    const zones = new Set(sessions.map(({ timezone }) => timezone));
    return [...zones].some((zone) => zoneName(date, zone) !== mine) ? mine : undefined;
  }, [sessions, key]);
}
