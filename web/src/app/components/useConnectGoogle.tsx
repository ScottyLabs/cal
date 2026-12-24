"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useGcalEvents } from "~/context/GCalEventsContext";
import { useToast } from "~/context/ToastContext";
import { API_BASE_URL } from "../utils/api/api";
import {
  checkGoogleAuthStatus,
  ensureCalendarExists,
  fetchBulkEventsFromCalendars,
  listGoogleCalendars,
  unauthorizeGoogle,
} from "../utils/api/googleCalendar";
import { formatGCalEvent } from "../utils/calendarUtils";
import type { CalendarFields } from "../utils/types";
import Modal from "./Modal";
import Button from "./ui/Button";
import { LoadError, Skeleton } from "./ui/States";

type Connection = "loading" | "none" | "expired" | "connected" | "failed";

const SHOWN_CALENDARS = "googleCalendars";

/** Leaves for Google's consent screen, which returns to this page. */
export function connectGoogle() {
  const back = `${window.location.origin}${window.location.pathname}?justConnected=true`;
  window.location.assign(`${API_BASE_URL}/google/authorize?redirect=${encodeURIComponent(back)}`);
}

/** The person's own calendars first, the primary one on top. */
const rank = ({ primary, accessRole }: CalendarFields) =>
  primary ? 0 : accessRole === "owner" ? 1 : 2;

/** What CMUCal does in a Google account. */
export function GoogleAccess() {
  return (
    <dl className="space-y-4 text-sm">
      <div>
        <dt className="font-medium">What it writes</dt>
        <dd className="mt-1 text-muted">
          Single events you add are copied to a new calendar named CMUCal, and taken out when you
          remove them. Courses and clubs are not copied, and your other calendars are never changed.
        </dd>
      </div>
      <div>
        <dt className="font-medium">What it reads</dt>
        <dd className="mt-1 text-muted">
          Events in the calendars you choose, to show them next to your classes. Only you see them,
          and they are not saved.
        </dd>
      </div>
    </dl>
  );
}

export function useConnectGoogle() {
  const { setGcalEvents, setIsGoogleConnected, setCmuCalendarId } = useGcalEvents();
  const toast = useToast();
  const [connection, setConnection] = useState<Connection>("loading");
  const [calendars, setCalendars] = useState<CalendarFields[]>([]);
  const [shownIds, setShownIds] = useState<string[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const load = useCallback(async () => {
    setConnection("loading");
    try {
      const { authorized, expired } = await checkGoogleAuthStatus();
      setIsGoogleConnected(authorized);
      if (!authorized) {
        const why = expired ? "expired" : "none";
        setConnection(why);
        return why;
      }
      // First, because it creates the calendar that added events are copied to.
      const { calendar_id } = await ensureCalendarExists();
      setCmuCalendarId(calendar_id);
      const others = (await listGoogleCalendars())
        .filter(({ id }) => id !== calendar_id)
        .sort((a, b) => rank(a) - rank(b));
      const saved = localStorage.getItem(SHOWN_CALENDARS);
      setCalendars(others);
      setShownIds(
        saved
          ? (JSON.parse(saved) as string[]).filter((id) => others.some((other) => other.id === id))
          : others.filter(({ primary }) => primary).map(({ id }) => id),
      );
      setConnection("connected");
      return "connected";
    } catch (error) {
      console.error("Failed to load Google Calendar", error);
      setConnection("failed");
      return "failed";
    }
  }, [setCmuCalendarId, setIsGoogleConnected]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const isBack = url.searchParams.has("justConnected");
    if (isBack) {
      url.searchParams.delete("justConnected");
      window.history.replaceState({}, "", url);
      setIsOpen(true);
    }
    void load().then((result) => {
      if (isBack && result === "none") setNotice("Google Calendar was not connected.");
      if (!isBack && result === "expired") {
        toast({
          message: "Google Calendar stopped syncing",
          action: { label: "Reconnect", onClick: connectGoogle },
        });
      }
    });
  }, [load, toast]);

  useEffect(() => {
    if (connection !== "connected") return;
    let current = true;
    const show = () => {
      if (shownIds.length === 0) return setGcalEvents([]);
      fetchBulkEventsFromCalendars(shownIds)
        .then((events) => {
          if (current) setGcalEvents(events.map((event) => formatGCalEvent(event, [])));
        })
        .catch(() => {
          if (!current) return;
          toast({
            message: "Could not load your Google events",
            action: { label: "Try again", onClick: show },
          });
        });
    };
    show();
    return () => {
      current = false;
    };
  }, [connection, shownIds, setGcalEvents, toast]);

  const toggle = (id: string) => {
    const next = shownIds.includes(id) ? shownIds.filter((x) => x !== id) : [...shownIds, id];
    localStorage.setItem(SHOWN_CALENDARS, JSON.stringify(next));
    setShownIds(next);
  };

  const disconnect = async () => {
    setIsDisconnecting(true);
    setNotice(null);
    try {
      await unauthorizeGoogle();
      localStorage.removeItem(SHOWN_CALENDARS);
      setIsGoogleConnected(false);
      setCmuCalendarId(null);
      setGcalEvents([]);
      setConnection("none");
      setNotice("Disconnected. The CMUCal calendar is still in your Google account.");
    } catch {
      setNotice("Could not disconnect. Please try again.");
    } finally {
      setIsDisconnecting(false);
    }
  };

  const close = () => {
    setIsOpen(false);
    setNotice(null);
  };

  const views: Record<Connection, { title: string; body: ReactNode; footer?: ReactNode }> = {
    loading: {
      title: "Google Calendar",
      body: (
        <div className="space-y-3 py-2">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      ),
    },
    none: {
      title: "Connect Google Calendar",
      body: <GoogleAccess />,
      footer: (
        <Button variant="primary" onClick={connectGoogle}>
          Connect
        </Button>
      ),
    },
    expired: {
      title: "Reconnect Google Calendar",
      body: (
        <p className="text-sm">
          The connection to your Google account ended, so single events you add are no longer copied
          to it.
        </p>
      ),
      footer: (
        <>
          <Button onClick={disconnect} disabled={isDisconnecting}>
            Stop syncing
          </Button>
          <Button variant="primary" onClick={connectGoogle}>
            Reconnect
          </Button>
        </>
      ),
    },
    connected: {
      title: "Google Calendar",
      body: (
        <>
          <p className="text-sm">
            Connected. Single events you add are copied to the CMUCal calendar in your Google
            account.
          </p>
          <h3 className="mb-1 mt-5 border-t border-line pt-5 text-sm font-medium text-muted">
            Show next to your classes
          </h3>
          {calendars.map((calendar) => (
            <label
              key={calendar.id}
              className="flex min-h-10 cursor-pointer items-center gap-3 text-sm max-md:min-h-11"
            >
              <input
                type="checkbox"
                checked={shownIds.includes(calendar.id)}
                onChange={() => toggle(calendar.id)}
                className="h-4 w-4 flex-shrink-0 accent-solid"
              />
              <span className="min-w-0 break-words">{calendar.summary}</span>
            </label>
          ))}
        </>
      ),
      footer: (
        <>
          <Button onClick={disconnect} disabled={isDisconnecting}>
            Disconnect
          </Button>
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        </>
      ),
    },
    failed: {
      title: "Google Calendar",
      body: <LoadError onRetry={load}>Could not reach Google Calendar.</LoadError>,
    },
  };
  const { title, body, footer } = views[connection];

  return {
    modals: (
      <Modal show={isOpen} onClose={close} title={title} footer={footer}>
        {notice && (
          <p role="status" className="mb-4 text-sm">
            {notice}
          </p>
        )}
        {body}
      </Modal>
    ),
    loading: connection === "loading",
    label:
      connection === "none"
        ? "Connect Google Calendar"
        : connection === "expired"
          ? "Reconnect Google Calendar"
          : "Google Calendar",
    open: () => setIsOpen(true),
  };
}
