import dayjs from "dayjs";
import timezonePlugin from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);
dayjs.extend(timezonePlugin);

/** A moment on the clock of a place, for the server, whose own clock is another one. It is only right where it was made. */
export const thereOf = (iso: string, timezone: string) =>
  new Date(dayjs(iso).tz(timezone).format("YYYY-MM-DDTHH:mm:ss"));
