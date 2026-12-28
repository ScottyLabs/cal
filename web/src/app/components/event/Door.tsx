"use client";

import { type CSSProperties, type ReactNode } from "react";
import { useAuth } from "~/context/AuthContext";
import { useData } from "../../data/useData";
import { useOften } from "../../data/useOften";
import { useNow } from "../../hooks/useNow";
import { fetchDoor } from "../../utils/api/events";
import { linkIdOf } from "../../utils/open";
import { textOn } from "../../utils/orgColors";
import { paperOf, posterStyle, sizeOf } from "../../utils/poster";
import type { Session } from "../../utils/session";
import WholeScreen from "../frame/WholeScreen";
import QrCode from "../ui/QrCode";
import { whenOpen } from "./checkIn";
import { posterOf } from "./times";
import { useEvent } from "./useEvent";
import "~/styles/door.css";

/** In milliseconds. */
const PAUSE = 3000;
const NOW = { fresh: PAUSE, isPlain: true };

/** The inks of its poster. */
function inksOf(session: Session) {
  const { paper, text, shape } = posterStyle(posterOf(session));
  if (!session.picture) return { paper, text, shape };
  const own = paperOf(session.picture);
  return { paper: own, text: textOn(own), shape: textOn(own) };
}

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
  const { event, error } = useEvent(id, wantedDay, linkKey);
  const session = event?.page && event.session;
  const canOpen = !!session?.guest_list && event!.isHosting;
  const about = session && { id: session.event_id, key: session.key };
  const day = session?.day ?? "";
  const key = canOpen ? `door/${session.event_id}/${day}` : "";
  const { data } = useData(key, () => fetchDoor(session!.event_id, day), NOW);
  const isLost = useOften(key, PAUSE);

  if (!session || !about) {
    if (!error) return <main className="h-full bg-canvas" />;
    return (
      <WholeScreen back="/">
        <main className="flex h-full items-center justify-center bg-canvas text-20">
          {error === "missing" ? "Event not found" : "Couldn't load this event."}
        </main>
      </WholeScreen>
    );
  }

  const page = `/events/${linkIdOf(about)}?day=${day}`;
  const { paper, text, shape } = inksOf(session);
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
      instead={
        !isSignedIn && (
          <button type="button" onClick={() => signIn()}>
            Sign in
          </button>
        )
      }
    >
      <main
        className="door"
        style={{ "--paper": paper, "--text": text, "--shape": shape } as CSSProperties}
      >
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
              <b>{here}</b> <span>of {signedUp} signed up</span>
            </p>
            <div aria-hidden className="door-bar">
              <i style={{ width: `${(100 * here) / Math.max(1, signedUp)}%` }} />
            </div>
          </div>
        )}
      </main>
    </WholeScreen>
  );
}
