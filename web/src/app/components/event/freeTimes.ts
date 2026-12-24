import type { FreeTimes } from "../../utils/api/organizations";
import { addDays, minutesOn, timeOn } from "../../utils/days";
import { endOf, hasHours, type Session, startOf } from "../../utils/session";

const SLOT = 15;
const STEP = 30;
const SHOWN = 3;
/** When people come to things, and when most of them do. */
const [EARLIEST, LATEST, USUAL] = [11 * 60, 21.5 * 60, 18 * 60];
/** An hour away from the usual time counts like so many of the followers being busy, and a Friday evening like more. */
const PER_HOUR = 0.007;
const FRIDAY_EVENING = 0.12;

/** How many followers are free for all of it when it starts then. */
export const freeAt = ({ free, start }: FreeTimes, at: Date): number | undefined => {
  const minutes = minutesOn(new Date(`${start}T00:00`), at);
  return free[Math.floor(minutes / (24 * 60))]?.[Math.floor((minutes % (24 * 60)) / SLOT)];
};

export type Suggestion = { start: Date; end: Date; count: number };

/** The best time of the three best days that are left in the week, where the person who hosts is free too. */
export function bestTimes(times: FreeTimes, minutes: number, sessions: Session[], now: Date) {
  const busy = sessions.filter((session) => session.going && hasHours(session));
  const sunday = new Date(`${times.start}T00:00`);
  const best = [0, 1, 2, 3, 4, 5, 6].flatMap((index) => {
    const day = addDays(sunday, index);
    if (day <= now) return [];
    let found: (Suggestion & { score: number }) | undefined;
    for (let from = EARLIEST; from + minutes <= LATEST; from += STEP) {
      const [start, end] = [timeOn(day, from), timeOn(day, from + minutes)];
      if (busy.some((session) => startOf(session) < end && endOf(session) > start)) continue;
      const count = freeAt(times, start)!;
      const isFriday = day.getDay() === 5 && from > 17 * 60;
      const score =
        count / times.followers -
        (Math.abs(from - USUAL) / 60) * PER_HOUR -
        (isFriday ? FRIDAY_EVENING : 0);
      if (!found || score > found.score) found = { start, end, count, score };
    }
    return found ? [found] : [];
  });
  return best
    .sort((a, b) => b.score - a.score)
    .slice(0, SHOWN)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}
