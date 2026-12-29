import { courseNumber, helpName } from "@components/calendar/names";
import { shortName } from "../utils/api/organizations";
import type { NextEvent } from "../utils/api/events";
import { onCampus } from "../utils/clock";
import { formatLength, formatStart } from "../utils/calendarUtils";
import { addDays, dayKey } from "../utils/days";
import { placeOf } from "../utils/places";
import { overAt } from "../utils/session";

const ROWS = 7;
/** Some courses have help all day. It gets this many rows, and more only when little else is on. */
const HELP = 3;

export type Row = {
  key: string;
  /** "Now", "6" or "7:30". */
  time: string;
  title: string;
  about: string;
  place: string;
  /** The code of its building, when it is on the map. */
  building?: string;
  /** "until 7 PM", "in 55 min", "Tomorrow, 5 PM" */
  when: string;
};

/** In minutes: when it is time to go. */
const SOON = 120;

function whenOf(start: Date, end: Date, now: Date) {
  if (start <= now) return end > start ? `until ${formatStart(end)}` : "";
  const minutes = Math.ceil((start.getTime() - now.getTime()) / 60_000);
  if (minutes <= SOON) return `in ${formatLength(minutes)}`;
  // The large number beside it has no room for AM and PM.
  const time = formatStart(start);
  if (dayKey(start) === dayKey(now)) return `Today, ${time}`;
  if (dayKey(start) === dayKey(addDays(now, 1))) return `Tomorrow, ${time}`;
  return `${start.toLocaleDateString("en-US", { weekday: "long" })}, ${time}`;
}

const isPlace = (kind: string) => !["unknown", "source"].includes(kind);

function toRow({ id, title, host, is_help, location, ...times }: NextEvent, now: Date): Row {
  const [start, end] = [onCampus(times.start), onCampus(times.end)];
  const { text, kind, building } = placeOf(location);
  const names = { host, title };
  return {
    key: `${id}/${times.start}`,
    time: start <= now ? "Now" : formatStart(start).replace(/ [AP]M/, ""),
    title: is_help ? courseNumber(names) : title,
    about: is_help ? helpName([names]) : shortName(host),
    // A screen has no link to follow to where the place is.
    place: isPlace(kind) ? text : "",
    building,
    when: whenOf(start, end, now),
  };
}

/** What a screen shows: things that someone can walk to, soonest first, and each of them once. Those whose place is not known fill what is left. */
export function nextRows(events: NextEvent[], now: Date): Row[] {
  const known = new Set<string>();
  const open = events.filter((event) => {
    const key = event.is_help ? courseNumber(event) : `${event.host}/${event.title}`;
    const isOnline = placeOf(event.location).kind === "online";
    if (isOnline || overAt(event) <= now || known.has(key)) return false;
    known.add(key);
    return true;
  });
  const isKnown = ({ location }: NextEvent) => isPlace(placeOf(location).kind);
  const campus = open.filter(({ is_help }) => !is_help);
  const others = [...campus.filter(isKnown), ...campus.filter((event) => !isKnown(event))].slice(
    0,
    ROWS,
  );
  const help = open.filter(({ is_help }) => is_help).slice(0, Math.max(HELP, ROWS - others.length));
  return [...help, ...others.slice(0, ROWS - help.length)]
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map((event) => toRow(event, now));
}
