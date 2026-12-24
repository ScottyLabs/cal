import { useEffect, useState } from "react";
import type { Writing } from "~/context/DraftContext";
import { type FreeTimes, getFreeTimes } from "../utils/api/organizations";
import { zoneName } from "../utils/dateService";
import { dayKey, fromKey, startOfWeek } from "../utils/days";
import { isTimed } from "../utils/draft";

const CAMPUS = "America/New_York";
const LONGEST = 12 * 60;
/** While it is dragged longer, its length is a new one every few milliseconds. */
const SETTLED = 200;

/** When the followers of the club or course that hosts are free, in the week of the event being written. */
export function useFreeTimes(writing?: Writing): FreeTimes | undefined {
  const [times, setTimes] = useState<FreeTimes>();
  const { draft, event } = writing ?? {};
  const ofEvent = event && event.org_type !== "PERSON" ? event.org_id : undefined;
  const host = Number(ofEvent ?? draft?.category?.org_id ?? 0);
  // They are counted on the clock of campus, so on another one they would be off.
  const isOnCampus =
    draft?.timeZone === CAMPUS && zoneName(new Date()) === zoneName(new Date(), CAMPUS);
  const minutes = draft && isTimed(draft) && !draft.when.allDay ? draft.when.minutes : 0;
  const isAsked = host > 0 && isOnCampus && minutes > 0 && minutes <= LONGEST;
  const week = isAsked ? dayKey(startOfWeek(fromKey(draft.when.startDate))) : "";

  useEffect(() => {
    if (!isAsked) return;
    let current = true;
    const timer = setTimeout(() => {
      void getFreeTimes(host, week, minutes)
        // Site admins edit events of hosts that they do not run.
        .catch(() => undefined)
        .then((found) => {
          if (current) setTimes(found);
        });
    }, SETTLED);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [isAsked, host, week, minutes]);

  // For another length, the last answer stays until the new one is there.
  return times?.host === host && times.start === week ? times : undefined;
}
