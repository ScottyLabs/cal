import { formatDay, formatLongDay, formatStart } from "./calendarUtils";
import { DAYS, fromKey } from "./days";
import { type Draft, filledQuestions, keepsPattern } from "./draft";
import { describeRepeat, type Repeat } from "./recurrence";
import type { Attendance, Tells } from "./types";

/** Which dates of an event a change is for: `from` that day (YYYY-MM-DD), and `only` that one or all later ones too. */
export type Dates = { from: string; only: boolean };

const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

/** What changes, seen from the people who go. */
export function changesOf(draft: Draft, first: Draft) {
  const { when } = draft;
  const isOnAnotherDay = when.startDate !== first.when.startDate;
  const isAtAnotherTime = isOnAnotherDay || when.startTime !== first.when.startTime;
  const isElsewhere = draft.location.trim() !== first.location.trim();
  const repeats = !keepsPattern(draft, first);
  // The same for every date: who can come, its kind, the poster and the hosts.
  const settings = (one: Draft) => {
    const { signUp, spots, closes, signUpLink, isListed, poster, picture, category, cohost } = one;
    const who = [signUp, spots, closes, filledQuestions(one), signUpLink, isListed];
    return [...who, one.topics, poster, picture, category?.id, cohost];
  };
  const isAnotherKind = when.allDay !== first.when.allDay || draft.timeZone !== first.timeZone;
  return {
    /** Whether one date can have all of it, and the others not. */
    fitsOneDate: !repeats && !isAnotherKind && isSame(settings(draft), settings(first)),
    /** Whether it makes a difference which dates it is for. */
    isOfDates:
      repeats ||
      isAnotherKind ||
      isElsewhere ||
      !isSame(when, first.when) ||
      draft.title.trim() !== first.title.trim() ||
      draft.description.trim() !== first.description.trim(),
    /** Whether those who go get to know: it starts at another time or place, or some dates are gone. */
    isNews:
      isAtAnotherTime ||
      isElsewhere ||
      isAnotherKind ||
      (repeats && first.repeat?.choice !== "none"),
  };
}

const timeOf = (date: string, time: string) => formatStart(new Date(`${date}T${time}`));

/** "8 PM instead of 7 PM" */
export function describeChange(draft: Draft, first: Draft) {
  const [now, before] = [draft.when, first.when];
  const isOnAnotherDay = now.startDate !== before.startDate;
  const isAtAnotherTime = !now.allDay && !before.allDay && now.startTime !== before.startTime;
  const nameOf = ({ startDate, startTime }: typeof now) =>
    [
      isOnAnotherDay && formatDay(fromKey(startDate)),
      isAtAnotherTime && timeOf(startDate, startTime),
    ]
      .filter(Boolean)
      .join(", ");
  const place = draft.location.trim();
  const parts: string[] = [];
  if (isOnAnotherDay || isAtAnotherTime) parts.push(`${nameOf(now)} instead of ${nameOf(before)}`);
  else if (now.allDay !== before.allDay) parts.push(now.allDay ? "All day" : "No longer all day");
  else if (!now.allDay && now.endTime !== before.endTime) {
    parts.push(
      `Ends at ${timeOf(now.endDate, now.endTime)} instead of ${timeOf(before.endDate, before.endTime)}`,
    );
  } else if (now.endDate !== before.endDate) {
    parts.push(`Ends ${formatDay(fromKey(now.endDate))}`);
  }
  if (place !== first.location.trim()) {
    parts.push(
      [place || "Location TBA", first.location.trim()].filter(Boolean).join(" instead of "),
    );
  }
  if (draft.title.trim() !== first.title.trim()) parts.push(`Renamed to ${draft.title.trim()}`);
  if (draft.description.trim() !== first.description.trim()) parts.push("New description");
  return parts.join(", ");
}

/** "Fridays at 8 PM", or when it stays at its time the same as for one date. */
export function describeLater(draft: Draft, first: Draft) {
  const { when, repeat } = draft;
  if (repeat?.choice === "none") return "No later dates";
  const isSameTime =
    when.startDate === first.when.startDate && when.startTime === first.when.startTime;
  if (!repeat || (isSameTime && isSame(repeat, first.repeat))) return describeChange(draft, first);
  const pattern = (one: Repeat | null) => ({ ...one, skipsDaysOff: undefined });
  if (isSameTime && isSame(pattern(repeat), pattern(first.repeat))) {
    return `${repeat.skipsDaysOff ? "Skips" : "Includes"} breaks and holidays`;
  }
  const time = when.allDay ? "" : timeOf(when.startDate, when.startTime);
  if (repeat.choice === "weekly" && keepsPattern(draft, first)) {
    const days = `${DAYS[fromKey(when.startDate).getDay()]}s`;
    return time ? `${days} at ${time}` : days;
  }
  // Not until when, because the dates after that can be a series of their own.
  const said = keepsPattern(draft, first)
    ? { ...repeat, ends: "on" as const, goesOn: true }
    : repeat;
  return [describeRepeat(said, when.startDate), time].filter(Boolean).join(", ");
}

/** "Only Friday, January 22" */
export const onlyOn = (day: string) => `Only ${formatLongDay(fromKey(day))}`;

/** "34 came". Nothing where nobody was. */
export const attendanceOf = ({ came, going }: Attendance) =>
  came ? `${came} came` : going ? `${going} going` : undefined;

export const NOBODY: Tells = { date: 0, later: 0 };

/** "40 people will see this in CMU Cal". Without email they only do once they open it, so the host is not told that they know. */
export const willSee = (count: number, tells: Pick<Tells, "by_email">, what = "this") =>
  `${people(count)} will see ${what} in CMU Cal${tells.by_email ? " or by email" : ""}`;

/** "40 people" */
export const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);
