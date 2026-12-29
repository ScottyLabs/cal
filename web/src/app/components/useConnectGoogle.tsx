"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useGoogle } from "~/context/GoogleContext";
import { useToast } from "~/context/ToastContext";
import { API_BASE_URL } from "../utils/api/api";
import GoogleAccess from "./GoogleAccess";
import Modal from "./Modal";
import Button from "./ui/Button";
import { LoadError, Skeleton } from "./ui/States";

/** Leaves for Google's consent screen, which returns to this page. */
export function connectGoogle() {
  const back = `${window.location.origin}${window.location.pathname}?justConnected=true`;
  window.location.assign(`${API_BASE_URL}/google/authorize?redirect=${encodeURIComponent(back)}`);
}

/** The dialog about the connection, and what there is to say about it on its own. */
export function useConnectGoogle() {
  const google = useGoogle();
  const { connection, isConnected, hasFailed, calendars, shownIds, toggle } = google;
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const isBack = useRef(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("justConnected")) return;
    url.searchParams.delete("justConnected");
    window.history.replaceState({}, "", url);
    isBack.current = true;
    setIsOpen(true);
  }, []);

  const hasExpired = connection === "expired";
  useEffect(() => {
    if (isBack.current && connection === "none") setNotice("Google Calendar wasn't connected.");
    if (connection !== "loading") isBack.current = false;
  }, [connection]);
  useEffect(() => {
    if (!hasExpired || isBack.current) return;
    toast({
      message: "Google Calendar stopped syncing",
      action: { label: "Reconnect", onClick: connectGoogle },
    });
  }, [hasExpired, toast]);
  const isMissing = isConnected && hasFailed;
  const retry = useRef(google.retry);
  retry.current = google.retry;
  useEffect(() => {
    if (!isMissing) return;
    toast({
      message: "Couldn't load your Google events",
      action: { label: "Try again", onClick: () => retry.current() },
    });
  }, [isMissing, toast]);

  const disconnect = async () => {
    setIsDisconnecting(true);
    setNotice(null);
    try {
      await google.disconnect();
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

  const views: Record<typeof connection, { title: string; body: ReactNode; footer?: ReactNode }> = {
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
      body: <GoogleAccess onLeave={close} />,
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
          Google Calendar was disconnected. Reconnect your Andrew Google account to keep syncing.
        </p>
      ),
      footer: (
        <>
          <Button onClick={() => void disconnect()} disabled={isDisconnecting}>
            Disconnect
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
          <p>
            Your classes and events sync to the CMU Cal calendar in your Google account. To get
            reminders, turn on notifications for that calendar in Google Calendar.
          </p>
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
      body: <LoadError onRetry={google.retry}>Couldn't reach Google Calendar.</LoadError>,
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
    isConnected,
    label:
      connection === "none"
        ? "Connect Google Calendar"
        : connection === "expired"
          ? "Reconnect Google Calendar"
          : "Google Calendar",
    open: () => setIsOpen(true),
  };
}
