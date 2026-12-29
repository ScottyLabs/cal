"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useData } from "../../data/useData";
import { useNow } from "../../hooks/useNow";
import { fetchDoor } from "../../utils/api/events";
import { linkIdOf } from "../../utils/open";
import { sizeOf } from "../../utils/poster";
import WholeScreen from "../frame/WholeScreen";
import QrCode from "../ui/QrCode";
import { whenOpen } from "./checkIn";
import FindGuest from "./FindGuest";
import { inksOf } from "./inks";
import { sessionOf, useEventPage } from "./useEvent";
import "~/styles/door.css";

const NOW = { fresh: 3000, every: 3000, isBrief: true };
/** In milliseconds: how often it looks whether the event moved. */
const LOOK = 15_000;
/** In milliseconds: after so long without an answer, the code is about to be too old. */
const TOO_LONG = 15_000;

type Props = {
  id: number;
  /** YYYY-MM-DD, the next date when left out. */
  day?: string;
  /** From its link, when only people with the link can see it. */
  linkKey?: string;
  /** Where the site is, for the link in the code. */
  site: string;
};

/** The screen at the door: guests scan its code with their own phone, and it greets them. */
export default function Door({ id, day: wantedDay, linkKey, site }: Props) {
  const { isSignedIn, signIn } = useAuth();
  const now = useNow();
  const { data: found, page: about, error } = useEventPage(id, wantedDay, linkKey, LOOK);
  const session = about && sessionOf(about);
  const canOpen = !!session?.guest_list && !!session.hosting;
  const day = session?.day ?? "";
  const key = canOpen ? `door/${session.event_id}/${day}` : "";
  const load = async () => ({ ...(await fetchDoor(session!.event_id, day)), at: Date.now() });
  const { data } = useData(key, load, NOW);
  // The answer after which there was none for too long. It can also be that nothing says that it failed.
  const [last, setLast] = useState<number>();
  const at = data?.at ?? 0;
  const isLost = last === at;
  const [isFinding, setIsFinding] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLast(at), TOO_LONG);
    return () => clearTimeout(timer);
  }, [at]);

  if (!session) {
    const isCanceled = !!found && "canceled" in found;
    if (!error && !isCanceled) return <main className="h-full bg-canvas" />;
    return (
      <WholeScreen back="/">
        <main className="flex h-full items-center justify-center bg-canvas text-20">
          {isCanceled && "This event was canceled."}
          {error && (error === "missing" ? "Event not found" : "Couldn't load this event.")}
        </main>
      </WholeScreen>
    );
  }

  const page = `/events/${linkIdOf(about)}?day=${day}`;
  const { here = 0, signed_up: signedUp = 0, names = [] } = data ?? {};
  let code: ReactNode;
  if (!canOpen) {
    code = isSignedIn ? "Only the hosts can check people in" : "Sign in to check people in";
  } else if (isLost) code = "Couldn't connect. The code will be back once you're online.";
  else if (data && !data.key) code = whenOpen(session, now);
  const link = data?.key && !code && `${site}${page}&door=${data.key}`;

  return (
    <WholeScreen
      back={page}
      more={
        data?.key && (
          <button type="button" onClick={() => setIsFinding(true)}>
            Find a guest
          </button>
        )
      }
      instead={
        !isSignedIn && (
          <button type="button" onClick={() => signIn()}>
            Sign in
          </button>
        )
      }
    >
      <main className="door" style={inksOf(session)}>
        <h1 className={`door-title door-${sizeOf(session.title)}`}>{session.title}</h1>
        <div className="door-code">
          {link && (
            <>
              <QrCode link={link} label="QR code to check in" />
              <p>Scan to check in</p>
            </>
          )}
          {code && <p>{code}</p>}
        </div>
        {data && (
          <div className="door-count">
            <ul aria-label="Just arrived" aria-live="polite">
              {names.map(({ name, at }) => (
                <li key={`${name}/${at}`}>{name}</li>
              ))}
            </ul>
            <p>
              <b>{here}</b> <span>of {signedUp} here</span>
            </p>
            <div aria-hidden className="door-bar">
              <i style={{ width: `${(100 * here) / Math.max(1, signedUp)}%` }} />
            </div>
          </div>
        )}
      </main>
      {isFinding && <FindGuest session={session} onClose={() => setIsFinding(false)} />}
    </WholeScreen>
  );
}
