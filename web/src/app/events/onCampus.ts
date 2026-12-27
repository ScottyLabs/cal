import { MAP } from "../utils/campusMap";
import { addDays, dayKey, fromKey, minutesOn } from "../utils/days";
import { groupBy } from "../utils/helpers";
import { apartFrom, whereOf } from "../utils/places";
import { endOf, hasHours, startOf } from "../utils/session";
import type { Listed } from "./days";

/** How far the time moves at once, in minutes. */
export const STEP = 10;
/** What one bar stands for. */
export const BAR = 15;
export const MIDNIGHT = 24 * 60;
const MORNING = 8 * 60;
/** For an event that does not say when it ends. */
const UNKNOWN_END = 30;

/** A day, YYYY-MM-DD, and a time on it in minutes after midnight. */
export type Moment = { day: string; minutes: number };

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
      const end = minutesOn(midnight, endOf(event.session));
      return { ...event, start, end: end > start ? end : start + UNKNOWN_END };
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

/** Now, or the next time that something is on. */
export function openingAt(events: Listed[], now: Date): Moment {
  const today = fromKey(dayKey(now));
  const minutes = Math.floor(minutesOn(today, now) / STEP) * STEP;
  const times = events
    .filter(({ session }) => hasHours(session) && endOf(session) > now)
    .map(({ session }) => ({
      from: Math.max(minutes, Math.ceil(minutesOn(today, startOf(session)) / STEP) * STEP),
      end: minutesOn(today, endOf(session)),
    }))
    .filter(({ from, end }) => end > from)
    .map(({ from }) => from);
  const next = times.length > 0 ? times.reduce((a, b) => Math.min(a, b)) : minutes;
  return {
    day: dayKey(addDays(today, Math.floor(next / MIDNIGHT))),
    minutes: next % MIDNIGHT,
  };
}

/** Where the day begins: at 8, or in the hour of what is on before that. */
export function firstOf(events: Placed[]) {
  const first = events.reduce((least, { start }) => Math.min(least, start), MORNING);
  return Math.floor(Math.max(0, first) / 60) * 60;
}

/** How much is on in every quarter of an hour from `first` to midnight. */
export const barsOf = (events: Placed[], first: number) =>
  Array.from({ length: (MIDNIGHT - first) / BAR }, (_, i) => {
    const from = first + i * BAR;
    return events.filter(({ start, end }) => start < from + BAR && end > from).length;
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

/** By building, or by what is known of the others. */
export type Group = { building?: string; apart?: string; events: Placed[] };

const APART = ["Off campus", "Other locations", "Location TBA"];

/** The same events by building, in the order of `buildings`, and last what is in none of them. */
export function byBuilding(events: Placed[], buildings: string[]): Group[] {
  const apartOf = ({ building, session }: Placed) => (building ? undefined : apartFrom(session));
  const place = ({ building, apart }: Group) =>
    building ? buildings.indexOf(building) : buildings.length + APART.indexOf(apart!);
  return groupBy(events, (event) => event.building ?? apartOf(event)!)
    .map((group) => ({
      building: group[0]!.building,
      apart: apartOf(group[0]!),
      events: group,
    }))
    .sort((a, b) => place(a) - place(b));
}

/** "11 events", "no events" */
export const counted = (count: number) => `${count || "no"} ${count === 1 ? "event" : "events"}`;

const DAY = /^\d{4}-\d\d-\d\d$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** From `?day=2027-01-22&time=19:10`. */
export function fromAddress(params: URLSearchParams): Moment | undefined {
  const day = params.get("day") ?? "";
  const time = TIME.exec(params.get("time") ?? "");
  if (!DAY.test(day) || Number.isNaN(fromKey(day).getTime()) || !time) return undefined;
  const minutes = Number(time[1]) * 60 + Number(time[2]);
  return { day, minutes: Math.floor(minutes / STEP) * STEP };
}

/** The same address with another moment in it, or with none. */
export function withMoment(href: string, moment?: Moment) {
  const url = new URL(href);
  if (moment) {
    const { day, minutes } = moment;
    const time = [Math.floor(minutes / 60), minutes % 60];
    url.searchParams.set("day", day);
    url.searchParams.set("time", time.map((n) => String(n).padStart(2, "0")).join(":"));
  } else {
    url.searchParams.delete("day");
    url.searchParams.delete("time");
  }
  return url;
}
