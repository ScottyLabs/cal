"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, useEffect, useState } from "react";
import CampusMap from "../components/place/CampusMap";
import { useAwake } from "../hooks/useAwake";
import { useNow } from "../hooks/useNow";
import { useResource } from "../hooks/useResource";
import { fetchNextEvents } from "../utils/api/events";
import { formatStart } from "../utils/calendarUtils";
import { isScreenPath } from "../utils/open";
import { nextRows, type Row } from "./next";
import { QR, QR_SIZE } from "./qr";
import "~/styles/screen.css";

/** As on a poster. */
const INKS = ["#ef3a47", "#e98a3a", "#ef9aa0", "#5aa9dd", "#fdb515", "#f3ead2", "#719f94"];
const inkOf = (index: number) => INKS[index % INKS.length]!;
const inked = (index: number) => ({ "--ink-of": inkOf(index) }) as CSSProperties;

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

/** The buildings of the rows, each in the color of its first one. That of the chosen row is the brightest. */
function litBy(rows: Row[], chosen: number) {
  const lit: Record<string, string> = {};
  rows.forEach(({ building }, index) => {
    if (building) lit[building] ??= `color-mix(in oklab, ${inkOf(index)} 48%, var(--paper))`;
  });
  const building = rows[chosen]?.building;
  return building ? { ...lit, [building]: inkOf(chosen) } : lit;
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

  // Back to the map that it was opened from.
  useEffect(() => {
    const leave = () => router.push("/events?view=map");
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
    };
    // In full screen the browser takes Escape for itself.
    const onFullScreen = () => {
      if (!document.fullscreenElement) leave();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFullScreen);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFullScreen);
      // By a link, with the page still as large as the screen.
      if (document.fullscreenElement && !isScreenPath(window.location.pathname)) {
        void document.exitFullscreen();
      }
    };
  }, [router]);

  return (
    <main className="screen">
      <div className="screen-campus">
        <CampusMap lit={litBy(rows, chosen)} className="screen-map" />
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
            <b>See all events</b>
            <span>Scan to add them to your calendar</span>
          </p>
          <Link href="/">cmucal.com</Link>
        </footer>
      </div>
    </main>
  );
}
