import { campusNow } from "../../utils/clock";
import { toSession } from "../../utils/event";
import { addDays, dayKey, fromKey } from "../../utils/days";
import { startsAt } from "../../utils/meetings";
import type { Session } from "../../utils/session";
import type { OrgSummary, Series } from "../../utils/types";

/** In days: the most that useSessions loads at once. */
export const SPAN = 42;

const today = () => fromKey(dayKey(campusNow()));

/** The day of its next date, or today when it is on now. */
export const nextDay = (series: Series) =>
  new Date(Math.max(startsAt(series).getTime(), today().getTime()));

/** In groups whose next dates are less than `days` apart. `upcoming` is in order of start. */
export function inSpans(upcoming: Series[], days: number) {
  const spans: Series[][] = [];
  for (const series of upcoming) {
    const last = spans.at(-1);
    if (last && nextDay(series) < addDays(nextDay(last[0]!), days)) last.push(series);
    else spans.push([series]);
  }
  return spans;
}

/** Its next date as the calendar has it, or else as everyone can see it. */
export function sessionOf(series: Series, org: OrgSummary, sessions: Session[] = []): Session {
  const known = sessions.find(
    ({ event_id, start }) =>
      event_id === series.event_id && Date.parse(start) === Date.parse(series.start_datetime),
  );
  const { id = org.org_id, name = org.name, logo = org.logo } = series.host ?? {};
  return (
    known ?? {
      ...toSession({
        ...series,
        id: series.event_id,
        org_id: String(id),
        org: name,
        org_type: series.host ? undefined : (org.type ?? undefined),
        logo,
      }),
      day: series.day,
      key: series.key,
      repeats: series.repeats,
      guest_list: series.guest_list,
      signup_url: series.signup_url,
      signup_closes: series.signup_closes,
      cohost: series.cohost,
    }
  );
}
