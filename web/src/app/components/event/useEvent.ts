import { useRef } from "react";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useAuth } from "~/context/AuthContext";
import { AT_TIMES, useData } from "../../data/useData";
import { statusOf } from "../../utils/api/api";
import { fetchEventPage } from "../../utils/api/events";
import { getOrgSummary } from "../../utils/api/organizations";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey, fromKey, startOfWeek } from "../../utils/days";
import { linkIdOf } from "../../utils/open";
import { overAt, onSameDay, type Session } from "../../utils/session";
import type { EventPage, OrgSummary } from "../../utils/types";
import { useScan } from "./useScan";

/** One that is not on that day, and did not move from there, is shown on its next date. */
const loadPage = async (event: { id: number; key?: string }, day?: string) => {
  try {
    const page = await fetchEventPage(event, day);
    if (!("canceled" in page)) return page;
    // Its other dates may still be on.
    const next = await fetchEventPage(event).catch(() => undefined);
    const date = next && "date" in next ? next.date : undefined;
    return { ...page, next: date && overAt(date) > campusNow() ? date : undefined };
  } catch (error) {
    if (day && statusOf(error) === 404) return { ...(await fetchEventPage(event)), notOn: day };
    throw error;
  }
};

/** What the page of an event says, and with `every` again after so many milliseconds. */
export function useEventPage(id: number, day?: string, key?: string, every?: number) {
  const load = () => loadPage({ id, key }, day);
  const { data, ...rest } = useData(`event/${linkIdOf({ id, key })}/${day ?? ""}`, load, {
    ...AT_TIMES,
    every,
  });
  return { data, page: data && "id" in data ? data : undefined, ...rest };
}

/** For someone who is not signed in, or an event that the calendar does not have. */
export const sessionOf = (page: EventPage): Session =>
  onSameDay({
    ...page.date,
    title: page.title,
    all_day: page.all_day,
    timezone: page.timezone,
    host_id: page.host.id,
    host: page.host.name,
    logo: page.host.logo,
    cohost: page.cohost,
    kind: page.host.kind === "course" ? "help" : "event",
    repeats: page.repeats,
    going: page.you?.going ?? false,
    every: page.you?.every ?? false,
    waiting: !!page.you?.waiting,
    guest_list: page.guest_list,
    hosting: page.you?.hosting,
    poster: page.poster,
    picture: page.picture,
    ...(page.host.kind === "course" && { course_id: page.host.id }),
  });

export type EventData = {
  /** With the latest answer of the person. */
  session: Session;
  /** What else is on that week, once that is known. */
  sessions?: Session[];
  /** That is still on its way. */
  isWeekLoading: boolean;
  page?: EventPage;
  /** The page is on its way. */
  loading: boolean;
  /** Of a club or campus group. */
  host?: OrgSummary;
  isHostLoading: boolean;
  /** The person is one of those who hold it. */
  isHosting: boolean;
  /** Under their own name. */
  isOwn: boolean;
  /** What became of the code at the door. */
  scan: ReturnType<typeof useScan>;
};

/** One date of an event: at once from the calendar when it is there, and then with what only its page has. */
export function useEvent(id: number, day?: string, key?: string) {
  const { isSignedIn } = useAuth();
  const { selected } = useCalendar();
  const { data, page, error, retry } = useEventPage(id, day, key);
  const scan = useScan({ id, key, day: day ?? page?.date.day }, page);
  const shownDay = page?.date.day ?? day;
  const week = shownDay && startOfWeek(fromKey(shownDay));
  const { sessions, loading, failed } = useSessions(
    week ? dayKey(week) : "",
    week ? dayKey(addDays(week, 7)) : "",
  );

  // A link from before a series was changed leads to the one that goes on with it.
  const shownId = page?.id ?? id;
  const isShown = (session?: Session) => session?.event_id === shownId && session.day === shownDay;
  const found = sessions.find(isShown) ?? (isShown(selected) ? selected : undefined);
  // The calendar forgets some events that the person no longer goes to.
  const last = useRef<Session>(undefined);
  if (found) last.current = found;
  const known = found ?? (isShown(last.current) ? last.current : undefined);
  const session = known ?? (page && sessionOf(page));

  const canceled = data && "canceled" in data ? data : undefined;
  const from = page?.host ?? canceled?.org;
  const hostId = from && ["club", "group"].includes(from.kind) ? String(from.id) : "";
  const { data: host, error: hostError } = useData(hostId && `host/${hostId}`, () =>
    getOrgSummary(hostId),
  );

  const event: EventData | undefined = session && {
    // Its link can have changed since the calendar was loaded.
    session: { ...session, key: page ? page.key : session.key, logo: session.logo ?? host?.logo },
    sessions: isSignedIn && !loading && !failed ? sessions : undefined,
    isWeekLoading: isSignedIn && loading,
    page,
    loading: !data && !error,
    host,
    isHostLoading: !!hostId && !host && !hostError,
    isHosting: page ? !!page.you?.hosting : !!session.hosting,
    isOwn: !!page?.you?.hosting && page.host.kind === "person",
    scan,
  };
  return {
    event,
    classOf: data && "class_of" in data ? data.class_of : undefined,
    canceled,
    host,
    error,
    retry,
  };
}
