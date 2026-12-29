import type { Draft } from "./draft";
import { type Kind, withKind } from "./kinds";
import { choose, moveDays } from "./recurrence";
import { moveEndTime, moveStart, setAllDay } from "./when";

/** What the API reads on a flyer. Empty where the flyer does not say. */
export interface Flyer {
  title: string;
  date: string; // YYYY-MM-DD
  start_time: string; // HH:mm
  end_time: string;
  weekly: boolean;
  location: string;
  description: string;
  kinds: Kind[];
}

/** The draft with what the flyer says. The rest stays as it was. */
export function fillIn(draft: Draft, flyer: Flyer): Partial<Draft> {
  const { date, start_time, end_time } = flyer;
  let when = moveStart(start_time ? setAllDay(draft.when, false) : draft.when, {
    ...(date && { startDate: date }),
    ...(start_time && { startTime: start_time }),
  });
  // Without an end, it is as long as it was.
  if (start_time && end_time) when = moveEndTime(when, end_time);
  const repeat = draft.repeat && moveDays(draft.repeat, draft.when.startDate, when.startDate);
  return {
    when,
    repeat: repeat && flyer.weekly ? choose(repeat, "weekly", when.startDate) : repeat,
    ...(flyer.title && { title: flyer.title }),
    ...(flyer.location && { location: flyer.location }),
    ...(flyer.description && { description: flyer.description }),
    topics: flyer.kinds.reduce((topics, kind) => withKind(topics, kind, true), draft.topics),
  };
}

/** What a host has to look for elsewhere: "a time or location". */
export const missingOn = ({ date, start_time, location }: Flyer) =>
  [!date && "date", !start_time && "time", !location && "location"].filter(Boolean).join(" or ");
