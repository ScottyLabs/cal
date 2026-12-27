"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useGcalEvents } from "~/context/GCalEventsContext";
import { useAuth } from "~/context/AuthContext";
import { useToast } from "~/context/ToastContext";
import { API_BASE_URL } from "../utils/api/api";
import {
  checkGoogleAuthStatus,
  fetchGoogleEvents,
  listGoogleCalendars,
  unauthorizeGoogle,
} from "../utils/api/googleCalendar";
import { ownSession } from "../utils/calendarUtils";
import type { CalendarFields } from "../utils/types";
import GoogleAccess from "./GoogleAccess";
import Modal from "./Modal";
import Button from "./ui/Button";
import { LoadError, Skeleton } from "./ui/States";

type Connection = "loading" | "none" | "expired" | "connected" | "failed";

/** Which calendars each person of this browser shows. */
const SHOWN_CALENDARS = "googleCalendars";

/** Leaves for Google's consent screen, which returns to this page. */
export function connectGoogle() {
  const back = `${window.location.origin}${window.location.pathname}?justConnected=true`;
  window.location.assign(`${API_BASE_URL}/google/authorize?redirect=${encodeURIComponent(back)}`);
}

/** The person's own calendars first, the primary one on top. */
const rank = ({ primary, accessRole }: CalendarFields) =>
  primary ? 0 : accessRole === "owner" ? 1 : 2;

export function useConnectGoogle() {
  const { setGcalEvents, setIsGoogleConnected } = useGcalEvents();
  const toast = useToast();
  const shownKey = `${SHOWN_CALENDARS}:${useAuth().user?.sub ?? ""}`;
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
      const others = (await listGoogleCalendars()).sort((a, b) => rank(a) - rank(b));
      const saved = JSON.parse(localStorage.getItem(shownKey) ?? "null") as string[] | null;
      const known = saved?.filter((id) => others.some((other) => other.id === id));
      setCalendars(others);
      // None of those chosen before are there in another Google account.
      const isOther = !known || (known.length === 0 && saved!.length > 0);
      setShownIds(isOther ? others.filter(({ primary }) => primary).map(({ id }) => id) : known);
      setConnection("connected");
      return "connected";
    } catch (error) {
      console.error("Failed to load Google Calendar", error);
      setConnection("failed");
      return "failed";
    }
  }, [setIsGoogleConnected, shownKey]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const isBack = url.searchParams.has("justConnected");
    if (isBack) {
      url.searchParams.delete("justConnected");
      window.history.replaceState({}, "", url);
      setIsOpen(true);
    }
    void load().then((result) => {
      if (isBack && result === "none") setNotice("Google Calendar wasn't connected.");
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
      fetchGoogleEvents(shownIds)
        .then(({ events, failed }) => {
          if (!current) return;
          setGcalEvents(events.map(ownSession));
          if (failed > 0) {
            toast({
              message: "Couldn't load some of your Google events",
              action: { label: "Try again", onClick: show },
            });
          }
        })
        .catch(() => {
          if (!current) return;
          toast({
            message: "Couldn't load your Google events",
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
    localStorage.setItem(shownKey, JSON.stringify(next));
    setShownIds(next);
  };

  const disconnect = async () => {
    setIsDisconnecting(true);
    setNotice(null);
    try {
      await unauthorizeGoogle();
      localStorage.removeItem(shownKey);
      setIsGoogleConnected(false);
      setGcalEvents([]);
      setConnection("none");
      setNotice("Disconnected. You can delete the CMU Cal calendar in Google Calendar.");
    } catch {
      setNotice("Couldn't disconnect. Try again.");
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
        <p>
          Your Google account was disconnected. Reconnect it to keep your CMU Cal calendar up to
          date.
        </p>
      ),
      footer: (
        <>
          <Button onClick={() => void disconnect()} disabled={isDisconnecting}>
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
          <p>Your classes and events sync to the CMU Cal calendar in your Google account.</p>
          <h3 className="mb-1 mt-5 font-semibold">Show these calendars in CMU Cal</h3>
          {calendars.map((calendar) => (
            <label
              key={calendar.id}
              className="flex min-h-9 cursor-pointer items-center gap-2.5 max-md:min-h-11"
            >
              <input
                type="checkbox"
                checked={shownIds.includes(calendar.id)}
                onChange={() => toggle(calendar.id)}
                className="h-4 w-4 flex-shrink-0 accent-ink"
              />
              <span className="min-w-0 break-words">{calendar.summary}</span>
            </label>
          ))}
        </>
      ),
      footer: (
        <>
          <Button onClick={() => void disconnect()} disabled={isDisconnecting}>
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
      body: <LoadError onRetry={() => void load()}>Couldn't reach Google Calendar.</LoadError>,
    },
  };
  const { title, body, footer } = views[connection];

  return {
    modals: (
      <Modal show={isOpen} onClose={close} title={title} footer={footer}>
        {notice && (
          <p role="status" className="mb-4">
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
