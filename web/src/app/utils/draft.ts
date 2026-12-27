import type { EventType } from "../types/EventType";
import type { createEvent, updateEvent } from "./api/events";
import type { PosterEvent } from "./poster";
import {
  DAYS,
  fromRule,
  lastPossibleDay,
  noRepeat,
  type Repeat,
  toRule,
  untilOf,
} from "./recurrence";
import type { CategoryOrg } from "./types";
import {
  endsBeforeStart,
  isComplete,
  thisEvening,
  toInstants,
  type When,
  whenBetween,
  whenOf,
} from "./when";

/** An event as it is being written. */
export type Draft = {
  title: string;
  /** Where it goes when a club or course hosts it. Without one, the person does. Of an event that is there already, only once another one is chosen. */
  category?: CategoryOrg;
  when: When;
  timeZone: string;
  /** Null when it repeats in a way that the form has no controls for. */
  repeat: Repeat | null;
  location: string;
  description: string;
  guestList: boolean;
  poster?: number | null;
  picture?: string | null;
};

const CAMPUS_ZONES = new Map([
  ["America/New_York", "Pittsburgh"],
  ["Asia/Qatar", "Doha"],
  ["Africa/Kigali", "Kigali"],
]);

export const zoneCity = (timeZone: string) =>
  CAMPUS_ZONES.get(timeZone) ?? timeZone.split("/").at(-1)!.replaceAll("_", " ");

// Someone who plans a Pittsburgh meeting from home over break still means Pittsburgh time.
function campusZone() {
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return CAMPUS_ZONES.has(here) ? here : "America/New_York";
}

export type Times = { start: Date; end: Date };

export function newDraft(times?: Times, category?: CategoryOrg): Draft {
  const timeZone = campusZone();
  const when = times ? whenBetween(times.start, times.end, timeZone) : thisEvening(timeZone);
  return {
    title: "",
    category,
    when,
    timeZone,
    repeat: noRepeat(when.startDate),
    location: "",
    description: "",
    guestList: false,
  };
}

/** `event` as `fetchEvent` returns it. */
export function draftOf(event: EventType): Draft {
  const timeZone = event.event_timezone ?? "America/New_York";
  const when = whenOf(event, timeZone);
  return {
    title: event.title,
    when,
    timeZone,
    repeat: event.recurrence_rule
      ? fromRule(event.recurrence_rule, when.startDate, timeZone)
      : noRepeat(when.startDate),
    location: event.location,
    description: event.description ?? "",
    guestList: event.guest_list ?? false,
    poster: event.poster,
    picture: event.picture,
  };
}

/** Whether leaving would lose something: what was written of a new event, any change to an old one. */
export function hasChanges(draft: Draft, first: Draft, isNew: boolean) {
  if (!isNew) return JSON.stringify(draft) !== JSON.stringify(first);
  return [draft.title, draft.location, draft.description, draft.picture].some((text) =>
    text?.trim(),
  );
}

export const isTimed = ({ when }: Draft) => isComplete(when) && !endsBeforeStart(when);

/** Its times, once they are complete. */
export function timesOf({ when, timeZone }: Draft): Times {
  const { start_datetime, end_datetime } = toInstants(when, timeZone);
  return { start: new Date(start_datetime), end: new Date(end_datetime) };
}

/** With the times as they were entered, also for someone who plans from another timezone. An all-day event is on its day everywhere. */
export function posterOf({ when, title, poster, picture }: Draft): PosterEvent {
  if (!when.allDay) {
    const start = new Date(`${when.startDate}T${when.startTime}`);
    const end = new Date(`${when.endDate}T${when.endTime}`);
    return { title, poster, picture, start, end, allDay: false };
  }
  const [start, end] = [when.startDate, when.endDate].map((day) => new Date(`${day}T00:00`));
  return { title, poster, picture, start: start!, end: end!, allDay: true };
}

/** Where it is on the calendar, which is on the clock of the person who plans it. */
export const blockOf = (draft: Draft): PosterEvent => ({
  ...posterOf(draft),
  ...(!draft.when.allDay && timesOf(draft)),
});

// As in MAX_LENGTHS of the API.
const LONGEST = { title: 200, location: 200, description: 5000 };

const tooLong = (text: string, longest: number) =>
  text.trim().length > longest
    ? `Too long: ${text.trim().length} / ${longest} characters`
    : undefined;

function repeatError(repeat: Repeat, startDate: string): string | undefined {
  if (repeat.choice === "none") return;
  if (startDate > lastPossibleDay()) return "Repeating events must start in the next 6 months.";
  if (repeat.choice === "custom") {
    const { interval, frequency, days } = repeat.custom;
    const firstDay = new Date(startDate).getUTCDay();
    if (!Number.isInteger(interval) || interval < 1) return "Enter how often it repeats.";
    if (frequency === "WEEKLY" && !days.includes(firstDay)) {
      return `The first date is a ${DAYS[firstDay]}. Include it, or change the date.`;
    }
    if (repeat.ends === "after") {
      return repeat.count >= 1 && repeat.count <= 200 ? undefined : "Enter a number from 1 to 200.";
    }
  }
  if (repeat.goesOn) return;
  const until = untilOf(repeat, startDate);
  if (!until) return "Enter an end date.";
  if (until > lastPossibleDay()) return "The end date must be in the next 6 months.";
  if (until < startDate) return "The end date must be after the start date.";
}

function whenError(draft: Draft) {
  const { startDate, startTime, allDay } = draft.when;
  if (!startDate || !(allDay || startTime)) return "Enter a start date and time.";
  if (!isComplete(draft.when)) return "Enter an end time.";
  return isTimed(draft) ? undefined : "The end must be after the start.";
}

/** What has to change before it can be saved, by field. */
export function check(draft: Draft, first: Draft, isNew: boolean) {
  const { title, when, repeat, location, description } = draft;
  const moved = when.startDate !== first.when.startDate;
  return {
    title: title.trim() ? tooLong(title, LONGEST.title) : "Enter an event name.",
    when: whenError(draft),
    // A series that was fine until now is only checked again when it changes.
    repeat:
      when.startDate && repeat && (isNew || moved || repeat !== first.repeat)
        ? repeatError(repeat, when.startDate)
        : undefined,
    location: tooLong(location, LONGEST.location),
    description: tooLong(description, LONGEST.description),
  };
}

const fieldsOf = (draft: Draft) => ({
  title: draft.title.trim(),
  ...toInstants(draft.when, draft.timeZone),
  is_all_day: draft.when.allDay,
  event_timezone: draft.timeZone,
  location: draft.location.trim(),
  description: draft.description.trim(),
  poster: draft.poster,
});

const ruleOf = ({ repeat, when, timeZone }: Draft) =>
  repeat && repeat.choice !== "none" ? toRule(repeat, when.startDate, timeZone) : null;

export function toCreate(draft: Draft): Parameters<typeof createEvent>[0] {
  const { category, guestList } = draft;
  const rule = ruleOf(draft);
  return {
    ...fieldsOf(draft),
    ...(category && { org_id: category.org_id, category_id: category.id }),
    guest_list: guestList,
    ...(rule && { repeats: rule }),
  };
}

/** Only what was changed, so that what someone else changes meanwhile stays. */
export function toUpdate(draft: Draft, first: Draft): Parameters<typeof updateEvent>[1] {
  const rescheduled = JSON.stringify(draft.when) !== JSON.stringify(first.when);
  const allOf = (one: Draft): Record<string, unknown> => ({
    ...fieldsOf(one),
    guest_list: one.guestList,
    category_id: one.category?.id,
  });
  const before = allOf(first);
  const now = Object.entries(allOf(draft));
  return {
    ...Object.fromEntries(now.filter(([name, value]) => value !== before[name])),
    ...(draft.repeat &&
      (draft.repeat !== first.repeat || rescheduled) && { repeats: ruleOf(draft) }),
  };
}
