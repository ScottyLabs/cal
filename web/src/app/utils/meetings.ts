import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { formatStart } from "./calendarUtils";
import { onCampus } from "./clock";
import { fromKey } from "./days";
import { groupBy } from "./helpers";
import type { Series } from "./types";

dayjs.extend(utc);
dayjs.extend(timezone);

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const listFormat = new Intl.ListFormat("en-US");

type Dated = Pick<Series, "start_datetime" | "event_timezone" | "is_all_day">;

/** When it starts. An all-day event is on the same day everywhere. */
export const startsAt = ({ start_datetime, event_timezone, is_all_day }: Dated) =>
  is_all_day
    ? fromKey(dayjs(start_datetime).tz(event_timezone).format("YYYY-MM-DD"))
    : onCampus(start_datetime);

/** "Most Tuesdays and Thursdays, 7 PM", one for each time. */
export function usualTimes({ usual_days, start_datetime, event_timezone }: Series) {
  const next = dayjs(start_datetime).tz(event_timezone);
  const slots = usual_days.map(({ day, time }) => {
    const index = DAY_CODES.indexOf(day);
    if (!time) return { day: DAYS[index], time };
    const date = dayjs(next.format("YYYY-MM-DD")).day(index).format("YYYY-MM-DD");
    const start = onCampus(dayjs.tz(`${date}T${time}`, event_timezone).valueOf());
    return { day: DAYS[start.getDay()], time: formatStart(start) };
  });
  return groupBy(slots, ({ time }) => `${time}`).map((group) => {
    const days = `Most ${listFormat.format(group.map(({ day }) => `${day}s`))}`;
    return group[0]!.time ? `${days}, ${group[0]!.time}` : days;
  });
}

/** "every week", "most Mondays" or "12 more dates", with the time where it is not that of the next date. */
export function rhythmOf(series: Series) {
  if (series.repeats === "weekly") return "every week";
  const time = `, ${formatStart(onCampus(series.start_datetime))}`;
  const usual = usualTimes(series).map((text) => text.replace(time, "").replace("Most", "most"));
  if (usual.length > 0) return usual.join(", ");
  return series.more_dates > 0
    ? `${series.more_dates} more ${series.more_dates === 1 ? "date" : "dates"}`
    : undefined;
}
