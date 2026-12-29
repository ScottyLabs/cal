"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { propose, type Source } from "~/app/data/store";
import { useData, useKeys } from "~/app/data/useData";
import { daysOver, inRuns, within } from "~/app/data/weeks";
import {
  checkGoogleAuthStatus,
  chooseGoogleCalendars,
  fetchGoogleEvents,
  listGoogleCalendars,
  unauthorizeGoogle,
} from "~/app/utils/api/googleCalendar";
import { ownSession } from "~/app/utils/calendarUtils";
import { addDays, fromKey } from "~/app/utils/days";
import { inBrowser } from "~/app/utils/kept";
import { keyOf, type Session } from "~/app/utils/session";
import type { AuthStatus, CalendarFields } from "~/app/utils/types";
import { useAuth } from "./AuthContext";

type GoogleContextType = {
  connection: "loading" | "none" | "expired" | "connected" | "failed";
  isConnected: boolean;
  /** The events of all calendars that are shown are there, for the weeks that were asked for. */
  isKnown: boolean;
  /** Something could not be had, so there can be events that nobody sees here. */
  hasFailed: boolean;
  /** Of the person's own calendars, never of the CMUCal one, in the weeks that were asked for. */
  gcalEvents: Session[];
  /** Asks for more weeks, each by its Sunday (YYYY-MM-DD). */
  want: (sundays: string[]) => void;
  /** The person's own calendars first, the primary one on top. */
  calendars: CalendarFields[];
  /** Those whose events are shown. */
  shownIds: string[];
  toggle: (id: string) => void;
  retry: () => void;
  disconnect: () => Promise<void>;
};

const GoogleContext = createContext<GoogleContextType | null>(null);

const GOOGLE = "google/";
const STATUS = `${GOOGLE}status`;
const EVENTS = `${GOOGLE}events/`;
const MINUTE = 60_000;
/** The person changes it in Google, and the answer takes a while. */
const AS_GOOGLE = { fresh: 2 * MINUTE, every: 10 * MINUTE, isPlain: true };

const keyFor = (id: string, sunday: string) => `${EVENTS}${id}/${sunday}`;
const idOf = (key: string) => key.slice(EVENTS.length, -11);
const sundayOf = (key: string) => key.slice(-10);
const only = <T,>(all: T[]) => [...new Set(all)];

/** The API reads the calendars of a person one request at a time. */
let last: Promise<unknown> = Promise.resolve();

const EVENTS_OF: Source = {
  ...AS_GOOGLE,
  runs: (keys) =>
    inRuns(only(keys.map(sundayOf))).map((weeks) =>
      keys.filter((key) => weeks.includes(sundayOf(key))),
    ),
  load: async (keys) => {
    const weeks = only(keys.map(sundayOf)).sort();
    const answer = last.then(() =>
      fetchGoogleEvents(only(keys.map(idOf)), daysOver(weeks.map(fromKey))),
    );
    last = answer.catch(() => undefined);
    const { events, failed } = await answer;
    return keys.map((key) => {
      if (failed.includes(idOf(key))) return undefined;
      const sunday = fromKey(sundayOf(key));
      const own = events.filter(({ calendarId }) => calendarId === idOf(key));
      return own.map(ownSession).filter(within(sunday, addDays(sunday, 7)));
    });
  },
};

const rank = ({ primary, accessRole }: CalendarFields) =>
  primary ? 0 : accessRole === "owner" ? 1 : 2;
const loadCalendars = async () => (await listGoogleCalendars()).sort((a, b) => rank(a) - rank(b));

/** Those that the person chose, or else the primary one. In another Google account there are none of those chosen before. */
function shownOf(calendars: CalendarFields[], chosen: string[] | null) {
  const known = chosen?.filter((id) => calendars.some((calendar) => calendar.id === id));
  if (known && (known.length > 0 || chosen!.length === 0)) return known;
  return calendars.filter(({ primary }) => primary).map(({ id }) => id);
}

/** The person's Google Calendar, on every page. */
export function GoogleProvider({ children }: { children: ReactNode }) {
  const { isSignedIn, user } = useAuth();
  const slot = `googleCalendars:${user?.sub ?? ""}`;
  const {
    data: status,
    error: noStatus,
    retry: askStatus,
  } = useData(isSignedIn ? STATUS : "", checkGoogleAuthStatus, AS_GOOGLE);
  const isConnected = !!status?.authorized;
  // It was only kept in the browser once.
  const chosen = useMemo(
    () => status?.shown ?? (JSON.parse(inBrowser.get(slot) ?? "null") as string[] | null),
    [status, slot],
  );
  const {
    data: calendars,
    error: noCalendars,
    retry: askCalendars,
  } = useData(isConnected ? `${GOOGLE}calendars` : "", loadCalendars, AS_GOOGLE);
  const shownIds = useMemo(
    () => (isConnected && calendars ? shownOf(calendars, chosen) : []),
    [isConnected, calendars, chosen],
  );
  const [weeks, setWeeks] = useState<string[]>([]);
  // They stay, because what is open from one of them does too.
  const want = useCallback(
    (sundays: string[]) =>
      setWeeks((known) =>
        sundays.every((sunday) => known.includes(sunday)) ? known : only([...known, ...sundays]),
      ),
    [],
  );
  const {
    data,
    problem,
    version,
    retry: askEvents,
  } = useKeys<Session[]>(
    shownIds.flatMap((id) => weeks.map((sunday) => keyFor(id, sunday))),
    EVENTS_OF,
  );
  const gcalEvents = useMemo(() => {
    const sessions = data.flatMap((events) => events ?? []);
    // The same meeting can be in two calendars, and what goes on over a Saturday is in two weeks.
    return [...new Map(sessions.map((session) => [keyOf(session), session])).values()];
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the version says when the data is another
  }, [version]);

  let connection: GoogleContextType["connection"] = "connected";
  if (!isConnected) connection = status?.expired ? "expired" : "none";
  if (isSignedIn && !status) connection = "loading";
  if (noStatus || noCalendars) connection = "failed";

  const choose = (ids: string[]) => {
    void propose<AuthStatus>(
      STATUS,
      (now) => ({ ...now, shown: ids }),
      async () => {
        await chooseGoogleCalendars(ids);
        inBrowser.remove(slot);
      },
    ).catch((error) => console.error("Failed to save which calendars are shown", error));
  };

  return (
    <GoogleContext.Provider
      value={{
        connection,
        isConnected,
        hasFailed: !!(noStatus || noCalendars || problem),
        isKnown: isConnected && !!calendars && data.every((events) => events !== undefined),
        gcalEvents,
        want,
        calendars: calendars ?? [],
        shownIds,
        toggle: (id) =>
          choose(shownIds.includes(id) ? shownIds.filter((x) => x !== id) : [...shownIds, id]),
        retry: () => {
          if (noStatus) askStatus();
          if (noCalendars) askCalendars();
          if (problem) askEvents();
        },
        disconnect: async () => {
          const off = () => ({ authorized: false, expired: false, shown: null });
          await propose<AuthStatus>(STATUS, off, unauthorizeGoogle, [GOOGLE]);
          inBrowser.remove(slot);
        },
      }}
    >
      {children}
    </GoogleContext.Provider>
  );
}

export function useGoogle() {
  const context = useContext(GoogleContext);
  if (!context) throw new Error("useGoogle must be used within a GoogleProvider");
  return context;
}

/** The person's Google events, with those of these weeks as soon as they are there. */
export function useOwnEvents(sundays: string[]) {
  const { gcalEvents, want } = useGoogle();
  const all = sundays.join();
  // Before anything is drawn, or for a moment nothing there would mean that they are free.
  useLayoutEffect(() => {
    if (all) want(all.split(","));
  }, [all, want]);
  return gcalEvents;
}
