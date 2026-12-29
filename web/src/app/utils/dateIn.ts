import { addDays, DAYS } from "./days";

const MONTHS =
  "january february march april may june july august september october november december".split(
    " ",
  );
const NEAR: Record<string, number> = { yesterday: -1, today: 0, tonight: 0, tomorrow: 1 };
/** Further back than this, that day of the next year is meant. */
const RECENT = 60;

/** "sat", "satur" and "Saturday" are the last of the days. */
const startsOne = (names: string[], word: string) =>
  word.length < 3 ? -1 : names.findIndex((name) => name.toLowerCase().startsWith(word));

/** Of the last two digits. */
const yearOf = (digits?: string) => (digits ? 2000 + Number(digits) : undefined);

/** That day of the month, if there is one. */
function dayOf(today: Date, month: number, day: number, year?: number) {
  const date = new Date(year ?? today.getFullYear(), month, day);
  if (month < 0 || date.getMonth() !== month || date.getDate() !== day) return undefined;
  const isLongAgo = year === undefined && date < addDays(today, -RECENT);
  return isLongAgo ? new Date(today.getFullYear() + 1, month, day) : date;
}

/** The day that someone names: "tonight", "saturday", "oct 14", "14 october", "2/14", "the 14th". */
export function dateIn(text: string, now: Date): Date | undefined {
  const today = addDays(now, 0);
  const said = text
    .toLowerCase()
    .replaceAll(/[\s,.]+/g, " ")
    .trim()
    .replace(/^(on |this |the )+/, "");
  if (Object.hasOwn(NEAR, said)) return addDays(today, NEAR[said]!);
  const weekday = startsOne(DAYS, said);
  if (weekday >= 0) return addDays(today, (weekday - today.getDay() + 7) % 7);

  const slash = /^(\d\d?)\/(\d\d?)(?:\/(?:20)?(\d\d))?$/.exec(said);
  if (slash) return dayOf(today, Number(slash[1]) - 1, Number(slash[2]), yearOf(slash[3]));
  const american = /^([a-z]+) (\d\d?)(?:st|nd|rd|th)?(?: 20(\d\d))?$/.exec(said);
  if (american) {
    const [, month, day, year] = american;
    return dayOf(today, startsOne(MONTHS, month!), Number(day), yearOf(year));
  }
  const other = /^(\d\d?)(?:st|nd|rd|th)? (?:of )?([a-z]+)(?: 20(\d\d))?$/.exec(said);
  if (other) {
    const [, day, month, year] = other;
    return dayOf(today, startsOne(MONTHS, month!), Number(day), yearOf(year));
  }
  const alone = Number(/^(\d\d?)(?:st|nd|rd|th)$/.exec(said)?.[1]);
  const isOver = alone < today.getDate();
  return alone ? dayOf(today, (today.getMonth() + Number(isOver)) % 12, alone) : undefined;
}
