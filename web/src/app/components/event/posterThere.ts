import dayjs from "dayjs";
import timezonePlugin from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import type { PosterEvent } from "../../utils/poster";
import type { EventPage } from "../../utils/types";

dayjs.extend(utc);
dayjs.extend(timezonePlugin);

/** On the clocks where it is, and not on that of the server or of the person looking. Its dates are only right where they were made, so give a component the page and not this. */
export function posterThere(page: EventPage): PosterEvent {
  const { title, date, all_day, timezone, poster, picture } = page;
  const there = (iso: string) => new Date(dayjs(iso).tz(timezone).format("YYYY-MM-DDTHH:mm:ss"));
  return {
    title,
    start: there(date.start),
    end: there(date.end),
    allDay: all_day,
    poster,
    picture,
  };
}
