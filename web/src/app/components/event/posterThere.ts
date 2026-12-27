import type { PosterEvent } from "../../utils/poster";
import { thereOf } from "../../utils/there";
import type { CanceledPage, EventPage } from "../../utils/types";

/** On the clocks where it is, and not on that of the server or of the person looking. Its dates are only right where they were made, so give a component the page and not this. */
export function posterThere(page: EventPage): PosterEvent {
  const { title, date, all_day, timezone, poster, picture } = page;
  return {
    title,
    start: thereOf(date.start, timezone),
    end: thereOf(date.end, timezone),
    allDay: all_day,
    poster,
    picture,
  };
}

/** The same for a date that was canceled, whose own picture is gone. */
export function canceledThere(page: CanceledPage): PosterEvent {
  const { canceled: title, start, end, all_day, timezone, poster } = page;
  return {
    title,
    start: thereOf(start, timezone),
    end: thereOf(end, timezone),
    allDay: all_day,
    poster,
  };
}
