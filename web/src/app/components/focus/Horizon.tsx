import type { CSSProperties, ReactNode } from "react";
import { dayName, formatStart } from "../../utils/calendarUtils";
import { moonPath, moonPhase } from "../../utils/sky";
import Building from "../skyline/Building";
import { inksAt, paperStyle, skyOf, sunAt } from "../skyline/inks";
import type { Stop } from "./stops";

/** The height of a building, as a share of that of the screen. The same as in focus.css. */
const TALL = 0.23;
/** On a screen that is higher than wide there is room for these hours around now, and not for a whole day. */
const NARROW = [2, 7] as const;

const minutesOf = (date: Date) => date.getHours() * 60 + date.getMinutes();
/** "5:25", without AM and PM. */
const clock = (date: Date) => formatStart(date).replace(/ [AP]M/, "");
const withMinutes = (date: Date) => clock(date).replace(/^(\d+)$/, "$1:00");

/** Always the same number from 0 to 1 for the same event. */
function scatter(key: string, seed: number) {
  let hash = seed * 2_654_435_761;
  for (const letter of key) hash = Math.imul(hash ^ letter.codePointAt(0)!, 1_597_334_677);
  hash = Math.imul(hash ^ (hash >>> 15), 2_246_822_519);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
}

type Props = {
  now: Date;
  /** Of today, in order. */
  stops: Stop[];
  /** The first thing of the next day that has one. */
  upcoming?: Stop;
  /** Keys of what is still to come on campus tonight. Each is a star. */
  tonight: string[];
  /** Of the screen: how wide for its height. */
  shape: number;
  /** In place of what is said about the day, for someone without a schedule here or while it is not known. */
  title?: string;
  /** What to say while nobody knows whether they are free. */
  ask?: ReactNode;
};

/** The day as a poster that draws itself. What the person goes to stands on the horizon as its building, and the sun is over the time it is. */
export default function Horizon({ now, stops, upcoming, tonight, shape, title, ask }: Props) {
  const sky = skyOf(now);
  const isNight = sky === "night";
  const height = sunAt(now);
  const hour = minutesOf(now) / 60;
  const hours = stops.map((stop) => {
    const start = minutesOf(stop.start) / 60;
    return { start, end: start + (stop.end.getTime() - stop.start.getTime()) / 3_600_000 };
  });
  const [first, last] =
    shape < 1
      ? [hour - NARROW[0], hour + NARROW[1]]
      : [
          Math.min(8, hour, ...hours.map(({ start }) => start)) - 0.6,
          Math.max(22, hour + 1.8, ...hours.map(({ end }) => end)) + 0.8,
        ];
  const x = (at: number) => ((at - first) / (last - first)) * 100;

  const current = stops.find(({ start, end }) => start <= now && end > now);
  const next = stops.find(({ start }) => start > now);
  const later = next ?? upcoming;
  // Here the sun gets up to 73 degrees in summer. The moon has a place of its own.
  const up = isNight ? 38 : height * 0.75 + (height > 0 ? 4 : 0);

  let words: ReactNode = stops.length > 0 ? "Done for today" : "Free all day";
  if (next) words = `Free until ${formatStart(next.start)}`;
  if (ask) words = ask;
  if (current) words = `${current.name} until ${formatStart(current.end)}`;

  const style = {
    ...paperStyle(inksAt(now)),
    "--here": `${x(hour)}%`,
    "--up": `${up}vh`,
  } as CSSProperties;

  return (
    <main className="focus" style={style}>
      <p className="focus-words">
        <b>{title ?? words}</b>
        {title === undefined && later && (current || ask || !next) && (
          <span>
            {next ? "Next" : dayName(later.start, now)}: {later.name}, {formatStart(later.start)}
          </span>
        )}
      </p>
      <time className="sr-only">{formatStart(now)}</time>
      <div className="focus-sky" aria-hidden>
        {isNight &&
          tonight.map((key) => (
            <i
              key={key}
              className="focus-star"
              style={{
                left: `${scatter(key, 1) * 100}%`,
                top: `${scatter(key, 2) * 74}%`,
                scale: String(0.45 + scatter(key, 3)),
              }}
            />
          ))}
        {isNight ? (
          <svg viewBox="-1 -1 2 2" className="focus-moon">
            <circle r="1" className="focus-moon-dark" />
            <path d={moonPath(moonPhase(now))} />
          </svg>
        ) : (
          <span className="focus-sun" />
        )}
        <span className="focus-time">{withMinutes(now)}</span>
      </div>
      <div className="focus-mirror" aria-hidden>
        {[0, 1, 2, 3, 4, 5].map((line) => (
          <i key={line} />
        ))}
      </div>

      {/* For whoever walks by, and wants one too. */}
      <p className="focus-address">cmucal.com/focus</p>
      <ol className="focus-day">
        {stops.map((stop, i) => {
          const { start, end } = hours[i]!;
          if (end < first || start > last) return null;
          const wide = x(end) - x(start);
          const room = x(hours[i + 1]?.start ?? last) - x(start);
          const look = stop.end <= now ? "is-over" : stop === current ? "is-now" : "";
          return (
            <li
              key={stop.key}
              data-stop={stop.key}
              className={look}
              style={{ left: `${x(start)}%`, width: `${wide}%` }}
            >
              <Building place={stop.place} ratio={((wide / 100) * shape) / TALL} />
              <p style={{ maxWidth: `${room - 0.8}vw` }}>
                <time>{clock(stop.start)}</time>
                <b>{stop.name}</b>
                <span>{stop.place}</span>
              </p>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
