import type { EventType } from "../types/EventType";
import type { createEvent, updateEvent } from "./api/events";
import { CLOCK, onCampus } from "./clock";
import { DAYS, fromKey } from "./days";
import { linkOf } from "./links";
import type { createPlan } from "./api/plans";
import { type PosterEvent, posterNumber } from "./poster";
import { type PlanWhen, whenProblem } from "./plan";
import {
  follow,
  fromRule,
  lastPossibleDay,
  moveDays,
  noRepeat,
  type Repeat,
  toOpenRule,
  toRule,
  untilOf,
} from "./recurrence";
import type { CategoryOrg, Question } from "./types";
import {
  beforeStart,
  clockOf,
  endsBeforeStart,
  isComplete,
  minutesBefore,
  moveStart,
  thisEvening,
  toInstant,
  toInstants,
  type When,
  whenBetween,
  whenOf,
} from "./when";

/** An event as it is being written. */
export type Draft = {
  title: string;
  /** Where it goes when a club or course hosts it. Without one, the person does. Of an event that is there already, only once another one is chosen: null for the person. */
  category?: CategoryOrg | null;
  when: When;
  /** Instead of `when`: people are asked when they are free. */
  find?: PlanWhen;
  timeZone: string;
  /** Null when it repeats in a way that the form has no controls for. */
  repeat: Repeat | null;
  location: string;
  description: string;
  /** What kind of event it is, see utils/kinds.ts. */
  topics: string[];
  signUp: "none" | "here" | "elsewhere";
  /** As it is typed. Empty for no limit. */
  spots: string;
  /** The last moment to sign up, in minutes before the start, so that it moves along with the event. Null for none, empty while it is being typed. */
  closes: number | "" | null;
  /** What people are asked when they sign up. One without a text is not saved. */
  questions: Question[];
  /** Where people sign up elsewhere, as it is typed. */
  signUpLink: string;
  isListed: boolean;
  poster?: number | null;
  picture?: string | null;
  /** The second host. It has agreed, or is asked once this is saved. */
  cohost?: Cohost | null;
};

/** A person is asked by their Andrew ID. */
export type Cohost = {
  name: string;
  agreed?: boolean;
  /** Off when nobody runs it here, so that nobody can agree. */
  isManaged?: boolean;
} & ({ id: number; andrewId?: undefined } | { id?: undefined; andrewId: string });

export type Times = { start: Date; end: Date };

export function newDraft(times?: Times, category?: CategoryOrg): Draft {
  const timeZone = CLOCK;
  const when = times ? whenBetween(times.start, times.end, timeZone) : thisEvening(timeZone);
  return {
    title: "",
    category,
    when,
    timeZone,
    repeat: noRepeat(when.startDate),
    location: "",
    description: "",
    topics: [],
    signUp: "none",
    spots: "",
    closes: null,
    questions: [],
    signUpLink: "",
    isListed: true,
  };
}

const cohostOf = ({ id, name, andrew_id, agreed }: NonNullable<EventType["cohost"]>): Cohost =>
  andrew_id ? { andrewId: andrew_id, name, agreed } : { id: id!, name, agreed };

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
    topics: event.topics ?? [],
    signUp: event.guest_list ? "here" : event.signup_url ? "elsewhere" : "none",
    spots: String(event.spots ?? ""),
    closes: event.signup_closes
      ? minutesBefore(when, clockOf(event.signup_closes, timeZone))
      : null,
    questions: event.questions ?? [],
    signUpLink: event.signup_url ?? "",
    isListed: event.is_listed ?? true,
    // Another name does not give it another poster: people know it by the one it has.
    poster: event.poster ?? posterNumber({ title: event.title }),
    picture: event.picture,
    cohost: event.cohost && cohostOf(event.cohost),
  };
}

const WEEK = 7 * 24 * 3600_000;

/** As whom the person holds `event` again: its first host, or for someone who runs only the second, that one with the first. `mine`: where they can put events, which does not matter for a site admin. */
function hostsAgain(event: EventType, mine: CategoryOrg[], isAdmin: boolean) {
  const { cohost } = draftOf(event);
  const again = cohost && { ...cohost, agreed: undefined };
  if (event.org_type === "PERSON") return { category: undefined, cohost: again };
  const id = Number(event.category_id);
  if (cohost?.agreed && !isAdmin && !mine.some((category) => category.id === id)) {
    const isTheirs = mine.some(({ org_id }) => Number(org_id) === cohost.id);
    return {
      // Otherwise the second host is the person.
      category: isTheirs
        ? { org_id: String(cohost.id), organization_name: cohost.name }
        : undefined,
      cohost: { id: Number(event.org_id), name: event.org! },
    };
  }
  return {
    category: { id, org_id: event.org_id, organization_name: event.org! },
    cohost: again,
  };
}

/** The same event on other dates: the same weekday and time, in the first week that is after it and still to come. A series is as long as it was, so `event` is all of it and not as on one of its dates. */
export function draftAgain(event: EventType, mine: CategoryOrg[], isAdmin = false): Draft {
  const draft = draftOf(event);
  const { when, repeat } = draft;
  const today = clockOf(new Date().toISOString(), draft.timeZone).date;
  const passed = Math.max(0, Date.parse(today) - Date.parse(when.startDate));
  const weeks = Math.floor(passed / WEEK) + 1;
  const later = (date: string) =>
    new Date(Date.parse(date) + weeks * WEEK).toISOString().slice(0, 10);
  const moved = moveStart(when, { startDate: later(when.startDate) });
  return {
    ...draft,
    ...hostsAgain(event, mine, isAdmin),
    when: moved,
    // Without controls for how it repeats, that is chosen again.
    repeat: repeat
      ? {
          ...repeat,
          until: repeat.until && [later(repeat.until), lastPossibleDay()].sort()[0]!,
        }
      : noRepeat(moved.startDate),
  };
}

/** Whether leaving would lose something: what was written of a new event, any change to an old one. */
export function hasChanges(draft: Draft, first: Draft, isNew: boolean) {
  if (!isNew) return JSON.stringify(draft) !== JSON.stringify(first);
  const { title, location, description, picture, spots, signUpLink, questions } = draft;
  const asked = questions.flatMap(({ text, choices }) => [text, ...(choices ?? [])]);
  return [title, location, description, picture, spots, signUpLink, ...asked].some((text) =>
    text?.trim(),
  );
}

export const isTimed = ({ when, find }: Draft) =>
  !find && isComplete(when) && !endsBeforeStart(when);

/** Also in a way that the form has no controls for. */
export const isRepeating = ({ repeat }: Draft) => repeat?.choice !== "none";

/** Its times, once they are complete. */
export function timesOf({ when, timeZone }: Draft): Times {
  const { start_datetime, end_datetime } = toInstants(when, timeZone);
  return { start: onCampus(start_datetime), end: onCampus(end_datetime) };
}

/** With the times as they were entered. An all-day event is on its day everywhere. */
export function posterOf({ when, find, title, poster, picture }: Draft): PosterEvent {
  if (find) {
    const [start, end] = [find.first_day, find.last_day].map(fromKey);
    return { title, poster, start: start!, end: end!, allDay: true };
  }
  if (!when.allDay) {
    const start = new Date(`${when.startDate}T${when.startTime}`);
    const end = new Date(`${when.endDate}T${when.endTime}`);
    return { title, poster, picture, start, end, allDay: false };
  }
  const [start, end] = [when.startDate, when.endDate].map((day) => new Date(`${day}T00:00`));
  return { title, poster, picture, start: start!, end: end!, allDay: true };
}

/** Where it is on the calendar. */
export const blockOf = (draft: Draft): PosterEvent => ({
  ...posterOf(draft),
  ...(!draft.when.allDay && timesOf(draft)),
});

// As in the API.
export const LONGEST = {
  title: 200,
  location: 200,
  description: 5000,
  link: 500,
  question: 100,
  choice: 40,
};
const MOST_SPOTS = 2000;
export const MOST_QUESTIONS = 3;
export const MOST_CHOICES = 8;
const YEAR = 365 * 24 * 60;

const tooLong = (text: string, longest: number) =>
  text.trim().length > longest
    ? `Too long: ${text.trim().length} / ${longest} characters`
    : undefined;

/** What is wrong with how it repeats, and in which field. `isOpen`: the day is still to be chosen, and this is the last one that it can be. */
export function repeatProblem(
  repeat: Repeat,
  startDate: string,
  isOpen = false,
): { text: string; field: "choice" | "interval" | "end" } | undefined {
  const at = (field: "choice" | "interval" | "end", text: string) => ({ field, text });
  if (repeat.choice === "none") return;
  if (startDate > lastPossibleDay()) {
    return at("choice", "Repeating events must start in the next 6 months.");
  }
  if (repeat.choice === "custom") {
    const { interval, frequency, days } = repeat.custom;
    const firstDay = new Date(startDate).getUTCDay();
    if (!Number.isInteger(interval) || interval < 1) {
      return at("interval", "Enter how often it repeats.");
    }
    if (!isOpen && frequency === "WEEKLY" && !days.includes(firstDay)) {
      const name = DAYS[firstDay];
      return at("choice", `This event starts on a ${name}. Select ${name}, or change the date.`);
    }
    if (repeat.ends === "after") {
      const isCount = repeat.count >= 1 && repeat.count <= 200;
      return isCount ? undefined : at("end", "Enter a number from 1 to 200.");
    }
  }
  if (repeat.goesOn) return;
  const until = untilOf(repeat, startDate);
  if (!until) return at("end", "Enter an end date.");
  if (until > lastPossibleDay()) return at("end", "The end date must be in the next 6 months.");
  if (until < startDate) {
    return at("end", `The end date must be after the ${isOpen ? "last day" : "start date"}.`);
  }
}

function whenError(draft: Draft) {
  if (draft.find) return whenProblem(draft.find);
  const { startDate, startTime, allDay } = draft.when;
  if (!startDate || !(allDay || startTime)) return "Enter a start date and time.";
  if (!isComplete(draft.when)) return "Enter an end time.";
  return isTimed(draft) ? undefined : "The end must be after the start.";
}

/** The number of spots, once one is entered. */
export function enteredSpots({ spots }: Draft) {
  const number = /^\d{1,4}$/.test(spots.trim()) ? Number(spots) : 0;
  return number >= 1 && number <= MOST_SPOTS ? number : undefined;
}

export const newQuestion = (): Question => ({
  id: Math.random().toString(36).slice(2),
  text: "",
  choices: null,
  required: false,
});

/** Those that have a text, as they are saved. */
export const filledQuestions = ({ questions }: Draft) =>
  questions
    .filter(({ text }) => text.trim())
    .map((question) => ({ ...question, text: question.text.trim() }));

/** A new one is left out while nothing is in it. */
const isWithoutText = ({ text, choices }: Question) => !text.trim() && !!choices;

function closesError(closes: Draft["closes"]) {
  if (closes === null) return;
  if (closes === "") return "Enter a date and time for the deadline.";
  if (closes < 0) return "The deadline must be before the event starts.";
  if (closes > YEAR) return "The deadline must be within a year of the event.";
}

/** What has to change before it can be saved, by field. */
export function check(draft: Draft, first: Draft, isNew: boolean) {
  const { title, when, repeat, location, description, signUp, spots, signUpLink } = draft;
  // Nobody signs up for what has no time yet.
  const isElsewhere = signUp === "elsewhere" && !draft.find;
  const isHere = signUp === "here" && !draft.find;
  const link = isElsewhere ? linkOf(signUpLink) : undefined;
  const moved = when.startDate !== first.when.startDate;
  const startDate = draft.find?.last_day ?? when.startDate;
  return {
    title: title.trim() ? tooLong(title, LONGEST.title) : "Enter an event name.",
    when: whenError(draft),
    // A series that was fine until now is only checked again when it changes.
    repeat:
      startDate && repeat && (isNew || moved || repeat !== first.repeat)
        ? repeatProblem(repeat, startDate, !!draft.find)?.text
        : undefined,
    location: tooLong(location, LONGEST.location),
    description: tooLong(description, LONGEST.description),
    spots:
      isHere && spots.trim() && !enteredSpots(draft)
        ? `Enter a number from 1 to ${MOST_SPOTS}.`
        : undefined,
    closes: isHere ? closesError(draft.closes) : undefined,
    questions:
      isHere && draft.questions.some(isWithoutText)
        ? "Enter a question, or remove its choices."
        : undefined,
    link: isElsewhere && !link ? "Enter a link to sign up." : tooLong(link ?? "", LONGEST.link),
  };
}

const fieldsOf = (draft: Draft) => ({
  title: draft.title.trim(),
  ...toInstants(draft.when, draft.timeZone),
  is_all_day: draft.when.allDay,
  event_timezone: draft.timeZone,
  location: draft.location.trim(),
  description: draft.description.trim(),
  topics: draft.topics,
  poster: draft.poster,
});

/** `guest_list` is what makes going a sign-up. The API takes spots, a last day and questions only with it, and a link only without. */
function signUpOf(draft: Draft) {
  const { signUp, closes, when, timeZone, signUpLink, isListed } = draft;
  const isHere = signUp === "here";
  return {
    guest_list: isHere,
    spots: (isHere && enteredSpots(draft)) || null,
    signup_closes:
      isHere && typeof closes === "number" ? toInstant(beforeStart(when, closes), timeZone) : null,
    questions: (isHere && filledQuestions(draft).length > 0 && filledQuestions(draft)) || null,
    signup_url: (signUp === "elsewhere" && linkOf(signUpLink)) || null,
    is_listed: isListed,
  };
}

const ruleOf = ({ repeat, when, timeZone }: Draft) =>
  repeat && repeat.choice !== "none" ? toRule(repeat, when.startDate, timeZone) : null;

const hostOf = ({ category }: Draft) =>
  !!category && { org_id: category.org_id, category_id: category.id };

export function toCreate(draft: Draft): Parameters<typeof createEvent>[0] {
  const rule = ruleOf(draft);
  return {
    ...fieldsOf(draft),
    ...hostOf(draft),
    ...signUpOf(draft),
    ...(rule && { repeats: rule }),
  };
}

export function toPlan(draft: Draft): Parameters<typeof createPlan>[0] {
  const { title, location, description, event_timezone, poster } = fieldsOf(draft);
  const { find, repeat, timeZone } = draft;
  return {
    ...find!,
    repeats: repeat && toOpenRule(repeat, find!.last_day, timeZone),
    title,
    location,
    description,
    event_timezone,
    poster,
    ...hostOf(draft),
  };
}

const followed = ({ repeat, when }: Draft, startDate: string) =>
  repeat && follow(repeat, when.startDate, startDate);

/** Whether nobody changed how it repeats. The API then moves the pattern along with the date. */
export const keepsPattern = (draft: Draft, first: Draft) =>
  JSON.stringify(draft.repeat) === JSON.stringify(followed(first, draft.when.startDate));

/** The draft with another start, and with the days that it repeats on. */
export const moveTo = (draft: Draft, first: Draft, when: When): Pick<Draft, "when" | "repeat"> => ({
  when,
  repeat: keepsPattern(draft, first)
    ? followed(first, when.startDate)
    : draft.repeat && moveDays(draft.repeat, draft.when.startDate, when.startDate),
});

/** Only what was changed, so that what someone else changes meanwhile stays. */
export function toUpdate(draft: Draft, first: Draft): Parameters<typeof updateEvent>[1] {
  const allOf = (one: Draft): Record<string, unknown> => ({
    ...fieldsOf(one),
    ...signUpOf(one),
    category_id: one.category?.id,
    org_id: one.category === null ? null : one.category?.org_id,
  });
  const before = allOf(first);
  const now = Object.entries(allOf(draft));
  const isRenamed = draft.title.trim() !== first.title.trim();
  return {
    ...Object.fromEntries(
      now.filter(([name, value]) => JSON.stringify(value) !== JSON.stringify(before[name])),
    ),
    ...(isRenamed && { poster: draft.poster }),
    // The API refuses to end sign-ups while there are spots, which someone else can have added meanwhile.
    ...(first.signUp === "here" &&
      draft.signUp !== "here" && { spots: null, signup_closes: null, questions: null }),
    ...(draft.repeat && !keepsPattern(draft, first) && { repeats: ruleOf(draft) }),
  };
}

/** What one date can have for itself. */
export function toUpdateOne(draft: Draft, first: Draft): ReturnType<typeof toUpdate> {
  const { title, description, location, start_datetime, end_datetime } = toUpdate(draft, first);
  const changes = { title, description, location, start_datetime, end_datetime };
  return Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
}
