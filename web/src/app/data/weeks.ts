import { fetchCampusSessions, fetchSessions } from "../utils/api/calendar";
import { addDays, dayKey, fromKey, startOfWeek } from "../utils/days";
import { endOf, keyOf, type Session, startOf } from "../utils/session";
import { LIVE } from "./useData";
import type { Source } from "./store";

/** The most that the API says at once, with a day more on both sides. */
const MOST = 6;

/** The Sundays of the weeks from `start` up to `end`, all YYYY-MM-DD. */
export function weeksOf(start: string, end: string) {
  const weeks: string[] = [];
  for (let day = startOfWeek(fromKey(start)); day < fromKey(end); day = addDays(day, 7)) {
    weeks.push(dayKey(day));
  }
  return weeks;
}

/** What is on at some time between these days, or starts there. */
export const within = (from: Date, to: Date) => (session: Session) =>
  startOf(session) < to && (endOf(session) > from || startOf(session) >= from);

const sundayOf = (key: string) => key.slice(-10);

/** Those near each other, as far as one request goes. One week between them is asked for with them. */
export function inRuns(keys: string[]) {
  const runs: string[][] = [];
  for (const key of [...keys].sort()) {
    const run = runs.at(-1);
    const isNear = (other: string, weeks: number) =>
      sundayOf(key) < dayKey(addDays(fromKey(sundayOf(other)), 7 * weeks));
    if (run && isNear(run.at(-1)!, 3) && isNear(run[0]!, MOST)) run.push(key);
    else runs.push([key]);
  }
  return runs;
}

/** The days from the first of these weeks to the last, with one more on both sides, for people who are not on Pittsburgh's clock. */
export const daysOver = (weeks: Date[]) => ({
  start: dayKey(addDays(weeks[0]!, -1)),
  end: dayKey(addDays(weeks.at(-1)!, 8)),
});

/** A course that is open but not followed shows its sections too, so `courseId` adds it. */
export type Whose = { isSignedIn: boolean; scheduleId: number | null; courseId?: number };

/** The calendar of someone, with the weeks at keys that end with their Sunday. */
export const weeksFor = ({ isSignedIn, scheduleId, courseId }: Whose): Source => ({
  ...LIVE,
  runs: inRuns,
  load: async (keys) => {
    const weeks = keys.map((key) => fromKey(sundayOf(key)));
    const days = daysOver(weeks);
    const sessions = isSignedIn
      ? await fetchSessions({ schedule_id: scheduleId, ...days, course_id: courseId })
      : await fetchCampusSessions(days);
    return weeks.map((week) => sessions.filter(within(week, addDays(week, 7))));
  },
});

/** Several weeks as one list. What goes on over a Saturday is in two of them. */
export function joined(weeks: Session[][]) {
  if (weeks.length === 1) return weeks[0]!;
  return [...new Map(weeks.flat().map((session) => [keyOf(session), session])).values()];
}
