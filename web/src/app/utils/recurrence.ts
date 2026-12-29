import dayjs, { type Dayjs } from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { DAY_CODES, DAYS } from "./days";

dayjs.extend(utc);
dayjs.extend(timezone);

export type Frequency = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";

/** As the API stores it. */
export type RecurrenceRule = {
  frequency: Frequency | null; // null for dates without a pattern
  interval: number;
  count: number | null;
  until: string | null;
  by_day: string[] | null; // "TH", or "2TH" for the second Thursday of a month and "-1TH" for the last
  by_month: number | null;
  by_month_day: number | null;
  /** It leaves out breaks and holidays, which the API knows. */
  skips_days_off?: boolean;
};

/** How a plan repeats, as the API stores it: the days come with the time. */
export type OpenRule = Pick<
  RecurrenceRule,
  "frequency" | "interval" | "count" | "until" | "skips_days_off"
>;

/** The day of a month: its number, "the second Thursday" or "the last Thursday". */
export type MonthDay = "date" | "nth" | "last";

export type Pattern = {
  frequency: Frequency;
  interval: number;
  days: number[]; // of the week, Sunday is 0
  monthDay: MonthDay;
};

export type Preset = "weekly" | "biweekly" | "monthly";

/** What the form shows. */
export type Repeat = {
  choice: "none" | Preset | "custom";
  custom: Pattern;
  ends: "on" | "after"; // only custom can end after a number of times
  until: string | null; // YYYY-MM-DD, null for the end of the semester
  /** Without an end, as only an imported event can. Any end that is chosen takes its place. */
  goesOn?: boolean;
  count: number;
  skipsDaysOff?: boolean;
};

const PRESETS: Record<Preset, Pick<Pattern, "frequency" | "interval">> = {
  weekly: { frequency: "WEEKLY", interval: 1 },
  biweekly: { frequency: "WEEKLY", interval: 2 },
  monthly: { frequency: "MONTHLY", interval: 1 },
};
const NUMBERS = ["first", "second", "third", "fourth"];
const UNITS = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" };

const day = (date: string) => dayjs.utc(date);
const iso = (date: Dayjs) => date.format("YYYY-MM-DD");
const inOrder = (days: number[]) => [...days].sort((a, b) => a - b);

/** The API only makes the dates of the next 180 days. */
export const lastPossibleDay = () => iso(dayjs.utc().add(179, "day"));

/** Classes end on the last Friday of April and the first Friday of December, summer on the first Friday of August. */
export function semesterEnd(date: string): string {
  const year = day(date).year();
  const ends = [`${year}-04-24`, `${year}-08-01`, `${year}-12-01`, `${year + 1}-04-24`]
    .map(day)
    .map((from) => iso(from.add((5 - from.day() + 7) % 7, "day")));
  return ends.find((end) => end >= date)!;
}

export function untilOf(repeat: Repeat, startDate: string): string {
  if (repeat.until !== null) return repeat.until;
  const end = semesterEnd(startDate);
  return end < lastPossibleDay() ? end : lastPossibleDay();
}

export const noRepeat = (startDate: string): Repeat => ({
  choice: "none",
  custom: { frequency: "WEEKLY", interval: 1, days: [day(startDate).day()], monthDay: "nth" },
  ends: "on",
  until: null,
  count: 10,
});

function patternOf(repeat: Repeat, startDate: string): Pattern {
  if (repeat.choice === "custom") return repeat.custom;
  return {
    ...PRESETS[repeat.choice === "none" ? "weekly" : repeat.choice],
    days: [day(startDate).day()],
    monthDay: "nth",
  };
}

/** Custom starts from what was chosen before it. */
export const choose = (repeat: Repeat, choice: Repeat["choice"], startDate: string): Repeat =>
  choice === "custom"
    ? { ...repeat, choice, custom: patternOf(repeat, startDate) }
    : { ...repeat, choice };

const isLastOfMonth = (startDate: string) =>
  day(startDate).add(7, "day").month() !== day(startDate).month();

// Few months have a fifth one, so that counts as the last.
function weekOfMonth(startDate: string, monthDay: MonthDay): number {
  const nth = Math.ceil(day(startDate).date() / 7);
  return nth > 4 || (monthDay === "last" && isLastOfMonth(startDate)) ? -1 : nth;
}

function monthDayName(startDate: string, monthDay: MonthDay): string {
  if (monthDay === "date") return `day ${day(startDate).date()}`;
  const week = weekOfMonth(startDate, monthDay);
  return `the ${week < 0 ? "last" : NUMBERS[week - 1]} ${DAYS[day(startDate).day()]}`;
}

/** The ways to repeat every month from this date. The fourth Thursday can also be the last one. */
export function monthDays(startDate: string): { value: MonthDay; name: string }[] {
  const values: MonthDay[] = ["nth", "date"];
  if (isLastOfMonth(startDate) && weekOfMonth(startDate, "nth") > 0) values.push("last");
  return values.map((value) => ({ value, name: `On ${monthDayName(startDate, value)}` }));
}

/** "Every two weeks" */
function howOften({ frequency, interval }: Pick<Pattern, "frequency" | "interval">): string {
  const unit = UNITS[frequency];
  return interval === 1 ? `Every ${unit}` : `Every ${interval === 2 ? "two" : interval} ${unit}s`;
}

/** Without a date, the day is still to be chosen. */
export function presetName(preset: Preset, startDate?: string): string {
  const every = howOften(PRESETS[preset]);
  if (!startDate) return `${every} on the day you choose`;
  if (preset === "monthly") return `${every} on ${monthDayName(startDate, "nth")}`;
  return `${every} on ${DAYS[day(startDate).day()]}`;
}

function describePattern(pattern: Pattern, startDate: string): string {
  const { frequency, interval, days, monthDay } = pattern;
  const every = howOften(pattern);
  switch (frequency) {
    case "DAILY":
      return every;
    case "WEEKLY": {
      const names = inOrder(days)
        .map((i) => DAYS[i])
        .join(", ")
        .replace(/, ([^,]*)$/, " and $1");
      return interval === 1 ? `Every ${names}` : `${every} on ${names}`;
    }
    case "MONTHLY":
      return `${every} on ${monthDayName(startDate, monthDay)}`;
    case "YEARLY":
      return `${every} on ${day(startDate).format("MMMM D")}`;
  }
}

/** "Every Thursday until May 7", or "Every week until May 7" while the day is still to be chosen. */
export function describeRepeat(repeat: Repeat, startDate: string, isOpen = false): string {
  const own = patternOf(repeat, startDate);
  const pattern = isOpen ? howOften(own) : describePattern(own, startDate);
  if (repeat.choice === "custom" && repeat.ends === "after") {
    return `${pattern}, ${repeat.count} times`;
  }
  const until = untilOf(repeat, startDate);
  if (repeat.goesOn || !until) return pattern;
  return `${pattern} until ${day(until).format("MMM D")}`;
}

/** Moving the first date to a day that is not in the pattern moves the pattern. */
export function moveDays(repeat: Repeat, from: string, to: string): Repeat {
  if (!from || !to) return repeat;
  const { days } = repeat.custom;
  const [oldDay, newDay] = [day(from).day(), day(to).day()];
  if (days.includes(newDay) || !days.includes(oldDay)) return repeat;
  const moved = days.map((d) => (d + newDay - oldDay + 7) % 7);
  return { ...repeat, custom: { ...repeat.custom, days: moved } };
}

export function toRule(repeat: Repeat, startDate: string, timeZone: string): RecurrenceRule {
  const { frequency, interval, days, monthDay } = patternOf(repeat, startDate);
  const first = day(startDate);
  const counted = repeat.choice === "custom" && repeat.ends === "after";
  let byDay: string[] | null = null;
  if (frequency === "WEEKLY") byDay = inOrder(days).map((i) => DAY_CODES[i]!);
  if (frequency === "MONTHLY" && monthDay !== "date") {
    byDay = [`${weekOfMonth(startDate, monthDay)}${DAY_CODES[first.day()]}`];
  }
  return {
    frequency,
    interval,
    count: counted ? repeat.count : null,
    until:
      counted || repeat.goesOn
        ? null
        : dayjs.tz(`${untilOf(repeat, startDate)}T23:59:59`, timeZone).toISOString(),
    by_day: byDay,
    by_month: frequency === "YEARLY" ? first.month() + 1 : null,
    by_month_day:
      frequency === "YEARLY" || (frequency === "MONTHLY" && !byDay) ? first.date() : null,
    // Otherwise the API leaves that as it is.
    ...(repeat.skipsDaysOff !== undefined && { skips_days_off: repeat.skipsDaysOff }),
  };
}

/** The same if it starts on `date`, one of several days until `last`. It ends when it does for the last of them. */
export const startingOn = (repeat: Repeat, date: string, last: string): Repeat => ({
  ...repeat,
  custom: { ...repeat.custom, days: [day(date).day()], monthDay: "nth" },
  until: untilOf(repeat, last),
});

export function toOpenRule(repeat: Repeat, last: string, timeZone: string): OpenRule | null {
  if (repeat.choice === "none") return null;
  const { frequency, interval, count, until, skips_days_off } = toRule(repeat, last, timeZone);
  return { frequency, interval, count, until, skips_days_off };
}

export function fromOpenRule(rule: OpenRule, date: string, timeZone: string): Repeat {
  const none = noRepeat(date);
  const custom = { ...none.custom, frequency: rule.frequency!, interval: rule.interval };
  const own = toRule({ ...none, choice: "custom", custom }, date, timeZone);
  return fromRule({ ...own, ...rule }, date, timeZone)!;
}

/** All of its dates that the API makes, with those that it leaves out. */
export function datesOf(repeat: Repeat, startDate: string): string[] {
  const { frequency, interval, days, monthDay } = patternOf(repeat, startDate);
  if (repeat.choice === "none" || !startDate || !(interval >= 1)) return [];
  const isCounted = repeat.choice === "custom" && repeat.ends === "after";
  const until = isCounted || repeat.goesOn ? lastPossibleDay() : untilOf(repeat, startDate);
  const first = day(startDate);
  const monday = (date: Dayjs) => date.subtract((date.day() + 6) % 7, "day");
  const months = (date: Dayjs) => (date.year() - first.year()) * 12 + date.month() - first.month();
  const nth = weekOfMonth(startDate, monthDay);
  const isOnDay = (date: Dayjs) =>
    monthDay === "date"
      ? date.date() === first.date()
      : date.day() === first.day() &&
        (nth < 0 ? isLastOfMonth(iso(date)) : Math.ceil(date.date() / 7) === nth);
  const fits: Record<Frequency, (date: Dayjs) => boolean> = {
    DAILY: (date) => date.diff(first, "day") % interval === 0,
    WEEKLY: (date) =>
      days.includes(date.day()) && monday(date).diff(monday(first), "week") % interval === 0,
    MONTHLY: (date) => months(date) % interval === 0 && isOnDay(date),
    YEARLY: (date) => months(date) % (12 * interval) === 0 && date.date() === first.date(),
  };
  const dates: string[] = [];
  for (let date = first; iso(date) <= until; date = date.add(1, "day")) {
    if (fits[frequency](date)) dates.push(iso(date));
    if (isCounted && dates.length === repeat.count) break;
  }
  return dates;
}

const daysOf = (rule: RecurrenceRule) =>
  JSON.stringify([rule.frequency, rule.interval, rule.by_day, rule.by_month, rule.by_month_day]);

/** What the API makes of a series when only its first date moves: as many dates as before, so its last day can move too. */
export function follow(repeat: Repeat, from: string, to: string): Repeat {
  const next = moveDays(repeat, from, to);
  const patternOn = (one: Repeat, day: string) => daysOf(toRule(one, day, "UTC"));
  // While a year is typed, it is the year 2 first.
  if (!repeat.until || repeat.ends === "after" || !from || !(to >= "2000")) return next;
  if (patternOn(repeat, from) === patternOn(next, to)) return next;
  const count = datesOf(repeat, from).length;
  const dates = datesOf({ ...next, goesOn: true }, to);
  const [last = "", after] = [dates[count - 1], dates[count]];
  const until = last > repeat.until ? last : repeat.until;
  return { ...next, until: after && until >= after ? iso(day(after).subtract(1, "day")) : until };
}

/** Null for a rule the form has no controls for, such as "the first and third Thursday" from an imported calendar. */
export function fromRule(rule: RecurrenceRule, startDate: string, timeZone: string): Repeat | null {
  if (!rule.frequency) return null;
  const base = noRepeat(startDate);
  const byDay = rule.by_day ?? [];
  const weekly = rule.frequency === "WEEKLY";
  const common = {
    ends: rule.count ? ("after" as const) : ("on" as const),
    until: rule.until ? dayjs(rule.until).tz(timeZone).format("YYYY-MM-DD") : null,
    count: rule.count ?? base.count,
    ...(!rule.until && !rule.count && { goesOn: true }),
    ...(rule.skips_days_off && { skipsDaysOff: true }),
  };
  const custom = {
    frequency: rule.frequency,
    interval: rule.interval,
    days:
      weekly && byDay.length > 0 ? byDay.map((code) => DAY_CODES.indexOf(code)) : base.custom.days,
  };
  const candidates: Repeat[] = [
    ...(rule.count ? [] : (["weekly", "biweekly", "monthly"] as const)).map((choice) => ({
      ...base,
      ...common,
      choice,
    })),
    ...(["nth", "last", "date"] as const).map((monthDay) => ({
      ...common,
      choice: "custom" as const,
      custom: { ...custom, monthDay },
    })),
  ];

  // Imported rules may leave out what follows from the first date, and list days in any order.
  const plain = byDay.length === 0 && !rule.by_month && !rule.by_month_day;
  const wanted = daysOf({
    ...rule,
    by_day:
      byDay.length > 0
        ? [...byDay].sort((a, b) => DAY_CODES.indexOf(a) - DAY_CODES.indexOf(b))
        : null,
  });
  return (
    candidates.find((candidate) => {
      const made = toRule(candidate, startDate, timeZone);
      if (daysOf(made) === wanted) return true;
      const followsFromDate = made.frequency !== "MONTHLY" || !made.by_day;
      return (
        plain &&
        followsFromDate &&
        made.frequency === rule.frequency &&
        made.interval === rule.interval
      );
    }) ?? null
  );
}
