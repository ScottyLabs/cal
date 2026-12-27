"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, useEffect, useState } from "react";
import { useNow } from "../hooks/useNow";
import { useResource } from "../hooks/useResource";
import { fetchNextEvents } from "../utils/api/events";
import { formatStart } from "../utils/calendarUtils";
import { MAP, MAP_BOX } from "./campusMap";
import { nextRows, type Row } from "./next";
import { QR, QR_SIZE } from "./qr";
import "~/styles/screen.css";

/** As on a poster. */
const INKS = ["#ef3a47", "#e98a3a", "#ef9aa0", "#5aa9dd", "#fdb515", "#f3ead2", "#719f94"];
const inked = (index: number) => ({ "--ink-of": INKS[index % INKS.length] }) as CSSProperties;

const TURN = 5000;
const REFRESH = 5 * 60_000;

/** The rows one after the other, each for some seconds. */
function useTurn(count: number) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTurn((n) => n + 1), TURN);
    return () => clearInterval(timer);
  }, []);
  return count > 0 ? turn % count : -1;
}

/** Keeps the screen on, where the browser can. It lets go when the page is hidden. */
function useAwake() {
  useEffect(() => {
    let isGone = false;
    let lock: WakeLockSentinel | undefined;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      lock = await navigator.wakeLock?.request("screen").catch(() => undefined);
      if (isGone) void lock?.release();
    };
    const onChange = () => void ask();
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => {
      isGone = true;
      void lock?.release();
      document.removeEventListener("visibilitychange", onChange);
    };
  }, []);
}

function CampusMap({ rows, chosen }: { rows: Row[]; chosen: number }) {
  return (
    <svg aria-hidden viewBox={MAP_BOX} className="screen-map">
      {Object.entries(MAP).map(([code, shape]) => {
        const isChosen = rows[chosen]?.building === code;
        const index = isChosen ? chosen : rows.findIndex(({ building }) => building === code);
        const look = isChosen ? "is-chosen" : index >= 0 ? "is-on" : "";
        return <path key={code} d={shape} className={look} style={inked(Math.max(0, index))} />;
      })}
    </svg>
  );
}

/** What is on now and next on campus, for a screen in a hallway. */
export default function ScreenPage() {
  const now = useNow();
  const router = useRouter();
  // The server has another clock, and maybe another timezone.
  const [isHere, setIsHere] = useState(false);
  const [round, setRound] = useState(0);
  const [events, setEvents] = useState<Awaited<ReturnType<typeof fetchNextEvents>>>();
  const { data, error } = useResource(fetchNextEvents, String(round));
  const rows = nextRows(events ?? [], now);
  const chosen = useTurn(rows.length);
  useAwake();

  useEffect(() => setIsHere(true), []);

  // The last answer stays up while the next one loads, or when that fails.
  useEffect(() => {
    if (data) setEvents(data);
  }, [data]);
  useEffect(() => {
    const timer = setInterval(() => setRound((n) => n + 1), REFRESH);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.push("/");
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [router]);

  return (
    <main className="screen">
      <div className="screen-campus">
        <CampusMap rows={rows} chosen={chosen} />
        {isHere && (
          <p className="screen-clock">
            <time>{formatStart(now).replace(/ [AP]M/, "")}</time>
            <span>
              {now.toLocaleDateString("en-US", { weekday: "long" })}
              <br />
              {now.toLocaleDateString("en-US", { month: "long", day: "numeric" })}
            </span>
          </p>
        )}
      </div>
      <div className="screen-list">
        <h1>Happening on campus</h1>
        {events && rows.length === 0 && <p className="screen-empty">No upcoming events</p>}
        {error && !events && <p className="screen-empty">Couldn't load events.</p>}
        <ul>
          {rows.map(({ key, time, title, about, place, when }, index) => (
            <li
              key={key}
              className={index === chosen ? "is-chosen" : undefined}
              style={inked(index)}
            >
              <time>{time}</time>
              <div>
                <b>{title}</b>
                <span>{about}</span>
              </div>
              <div>
                {place && <strong>{place}</strong>}
                <span>{when}</span>
              </div>
            </li>
          ))}
        </ul>
        <footer>
          <svg
            role="img"
            aria-label="QR code for cmucal.com"
            viewBox={`-2 -2 ${QR_SIZE + 4} ${QR_SIZE + 4}`}
            shapeRendering="crispEdges"
          >
            <rect x="-2" y="-2" width={QR_SIZE + 4} height={QR_SIZE + 4} fill="white" />
            <path d={QR} />
          </svg>
          <p>
            <b>Add it to your calendar</b>
            <span>Scan to see what fits your schedule</span>
          </p>
          <Link href="/">cmucal.com</Link>
        </footer>
      </div>
    </main>
  );
}
