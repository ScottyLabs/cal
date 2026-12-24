import { useMemo } from "react";
import { zoneName } from "../../utils/dateService";
import type { Session } from "../../utils/session";

/** The name of the person's timezone, when something they see is in another one. */
export function useZone(sessions: Session[], day: Date) {
  return useMemo(() => {
    const mine = zoneName(day);
    const zones = new Set(sessions.map(({ timezone }) => timezone));
    return [...zones].some((zone) => zoneName(day, zone) !== mine) ? mine : undefined;
  }, [sessions, day.getTime()]);
}
