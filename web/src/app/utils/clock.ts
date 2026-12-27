import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { zoneName } from "./dateService";

dayjs.extend(utc);
dayjs.extend(timezone);

const CAMPUSES = new Map([
  ["America/New_York", "Pittsburgh"],
  ["Asia/Qatar", "Doha"],
  ["Africa/Kigali", "Kigali"],
]);

export const zoneCity = (timeZone: string) =>
  CAMPUSES.get(timeZone) ?? timeZone.split("/").at(-1)!.replaceAll("_", " ");

/** Where the device is. */
export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The clock of the whole app: that of the campus where the person is, and of Pittsburgh for everyone who is somewhere else. A class at 9 AM is at 9 AM also for someone who is home over break. */
export const CLOCK = CAMPUSES.has(deviceZone()) ? deviceZone() : "America/New_York";

/** "Pittsburgh time" */
export const CAMPUS_TIME = `${zoneCity(CLOCK)} time`;

const HOUR = 3_600_000;
const offsets = new Map<number, number>();

/** From UTC to our clock, which only changes on the hour. Asking for it is slow, and a week has hundreds of times. */
function offsetAt(time: number) {
  const hour = Math.floor(time / HOUR);
  const known = offsets.get(hour);
  if (known !== undefined) return known;
  const offset = dayjs(time).tz(CLOCK).utcOffset() * 60_000;
  offsets.set(hour, offset);
  return offset;
}

/** A moment as our clock shows it: its hours, day and month are those of campus, whatever the device thinks. Every Date in the app that is shown or compared is one of these, and `instantOf` is the way back. */
export function onCampus(instant: string | number): Date {
  const time = new Date(instant).getTime();
  const there = new Date(time + offsetAt(time));
  return new Date(
    there.getUTCFullYear(),
    there.getUTCMonth(),
    there.getUTCDate(),
    there.getUTCHours(),
    there.getUTCMinutes(),
    there.getUTCSeconds(),
    there.getUTCMilliseconds(),
  );
}

export const campusNow = () => onCampus(Date.now());

/** When our clock shows this: "2027-01-19T09:00". */
export const instantAt = (clock: string) => dayjs.tz(clock, CLOCK).toISOString();

export const instantOf = (date: Date) => instantAt(dayjs(date).format("YYYY-MM-DDTHH:mm:ss"));

/** "EST" where our clock is not the one that the person has, or not that of these places. */
export function clockName(date: Date, ...zones: string[]) {
  const name = zoneName(date, CLOCK);
  const isSame = [undefined, ...zones].every((zone) => zoneName(date, zone) === name);
  return isSame ? undefined : name;
}
