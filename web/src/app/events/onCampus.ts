import { MAP } from "../utils/campusMap";
import { addDays, fromKey, minutesOn } from "../utils/days";
import { groupBy } from "../utils/helpers";
import { whereOf } from "../utils/places";
import { endOf, overAt, hasHours, startOf } from "../utils/session";
import type { Listed } from "./days";

/** How far the time moves at once, in minutes. */
export const STEP = 10;
/** What one bar stands for. */
export const BAR = 15;
export const MIDNIGHT = 24 * 60;
const MORNING = 8 * 60;

/** A day, YYYY-MM-DD, and a time on it in minutes after midnight, or else all of it. */
export type Moment = { day: string; minutes?: number };

/** An event on one day. */
export type Placed = Listed & {
  /** In minutes after midnight: below zero from the evening before, and over 1440 into the next day. */
  start: number;
  end: number;
  /** The code of its building, when that is known and on our drawing. */
  building?: string;
};

function buildingOf({ session }: Listed) {
  const { building } = whereOf(session);
  return building && building in MAP ? building : undefined;
}

/** What is on at some time of the day, in order. */
export function placedOn(events: Listed[], day: string): Placed[] {
  const midnight = fromKey(day);
  return events
    .filter(({ session }) => hasHours(session))
    .map((event) => {
      const start = minutesOn(midnight, startOf(event.session));
      const end = minutesOn(midnight, overAt(event.session));
      return { ...event, start, end };
    })
    .filter(({ start, end }) => start < MIDNIGHT && end > 0)
    .map((event) => ({ ...event, building: buildingOf(event) }))
    .sort((a, b) => a.start - b.start);
}

/** What goes on all day or for weeks, on a day that it touches. */
export function allDayOn(events: Listed[], day: string) {
  const [from, to] = [fromKey(day), addDays(fromKey(day), 1)];
  return events.filter(
    ({ session }) => !hasHours(session) && startOf(session) < to && endOf(session) > from,
  );
}

export const isOn =
  (minutes: number) =>
  ({ start, end }: Pick<Placed, "start" | "end">) =>
    start <= minutes && end > minutes;

/** Where the day begins: at 8, or in the hour of what is on before that. */
export function firstOf(events: Placed[]) {
  const first = events.reduce((least, { start }) => Math.min(least, start), MORNING);
  return Math.floor(Math.max(0, first) / 60) * 60;
}

/** What is on in every quarter of an hour from `first` to midnight: the buildings, the one with the most on that day first, and last what is in none of them. */
export const barsOf = (events: Placed[], first: number, buildings: string[] = []) =>
  Array.from({ length: (MIDNIGHT - first) / BAR }, (_, i) => {
    const from = first + i * BAR;
    const placeOf = ({ building }: Placed) =>
      building ? buildings.indexOf(building) : buildings.length;
    return events
      .filter(({ start, end }) => start < from + BAR && end > from)
      .sort((a, b) => placeOf(a) - placeOf(b))
      .map(({ building }) => building);
  });

/** The time at this share of the bars, from 0 to 1. */
export function timeAt(share: number, first: number) {
  const minutes = first + share * (MIDNIGHT - first);
  return within(Math.round(minutes / STEP) * STEP, first);
}

/** The nearest time that the bars have. */
export const within = (minutes: number, first: number) =>
  Math.max(first, Math.min(MIDNIGHT - STEP, minutes));

/** The buildings of a day, the one with the most on first. */
export function ranked(events: Placed[]) {
  const length = (group: Placed[]) => group.reduce((sum, { start, end }) => sum + end - start, 0);
  return groupBy(
    events.filter(({ building }) => building),
    ({ building }) => building!,
  )
    .map((group) => ({ building: group[0]!.building!, count: group.length, length: length(group) }))
    .sort(
      (a, b) =>
        b.count - a.count || b.length - a.length || a.building.localeCompare(b.building, "en"),
    )
    .map(({ building }) => building);
}

/** An ink for as many buildings as there are inks. It is about the whole day, so a building keeps its ink while the time moves. */
export const inksOf = (buildings: string[], inks: readonly string[]) =>
  new Map(buildings.slice(0, inks.length).map((building, i) => [building, inks[i]!]));

/** What lights up on the map: where something is on, and where it begins later, with that time. */
export function litOf(events: Placed[], minutes: number) {
  const now = new Set<string>();
  const later = new Map<string, number>();
  for (const event of events) {
    const { building, start } = event;
    if (!building) continue;
    if (isOn(minutes)(event)) now.add(building);
    else if (start > minutes && !later.has(building)) later.set(building, start);
  }
  for (const building of now) later.delete(building);
  return { now, later };
}

/** "11 events", "no events" */
export const counted = (count: number) => `${count || "no"} ${count === 1 ? "event" : "events"}`;

const DAY = /^\d{4}-\d\d-\d\d$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** From `?day=2027-01-22&time=19:10`, or only the day. */
export function fromAddress(params: URLSearchParams): Moment | undefined {
  const day = params.get("day") ?? "";
  const time = TIME.exec(params.get("time") ?? "");
  if (!DAY.test(day) || Number.isNaN(fromKey(day).getTime())) return undefined;
  if (!time) return { day };
  const minutes = Number(time[1]) * 60 + Number(time[2]);
  return { day, minutes: Math.floor(minutes / STEP) * STEP };
}

/** The same address with another moment in it, or with none. */
export function withMoment(href: string, moment?: Moment) {
  const url = new URL(href);
  url.searchParams.delete("day");
  url.searchParams.delete("time");
  if (moment) url.searchParams.set("day", moment.day);
  if (moment?.minutes !== undefined) {
    const time = [Math.floor(moment.minutes / 60), moment.minutes % 60];
    url.searchParams.set("time", time.map((n) => String(n).padStart(2, "0")).join(":"));
  }
  return url;
}
