"use client";

import { type CSSProperties, type ReactNode, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import "~/styles/day.css";
import { useSchedule } from "~/context/ScheduleContext";
import { useNow } from "../../hooks/useNow";
import { useOpen } from "../../hooks/useOpen";
import { useWhenFree } from "../../hooks/useWhenFree";
import { shortName } from "../../utils/api/organizations";
import { dayName, formatLongDay, formatStart } from "../../utils/calendarUtils";
import { addDays, dayKey, fromKey } from "../../utils/days";
import { isUndecided } from "../../utils/sections";
import type { Session } from "../../utils/session";
import { askForCourses } from "../../utils/setup";
import { moonPath, moonPhase } from "../../utils/sky";
import { type Stop, stopsOn } from "../focus/stops";
import Building from "../skyline/Building";
import { inksAt, inksOfDay, paperStyle, skyOf, sunAt } from "../skyline/inks";

/** The hours that are always on it. */
const [FIRST, LAST] = [8, 22];
/** Of a building in pixels, as in day.css. */
const TALL = 58;
/** About as wide as the poster is, to know how wide a building is for its height. */
const WIDE = 360;
/** More letters are set smaller. */
const [SHORT, LONG] = [15, 27];

const listFormat = new Intl.ListFormat("en-US");
const hourOf = (date: Date) => date.getHours() + date.getMinutes() / 60;
const clock = (date: Date) => formatStart(date).replace(/ [AP]M/, "");

type Said = { large: string; small?: ReactNode };

/** What someone looks at their calendar for: until when they are free or busy, and what comes then. */
function sayDay(stops: Stop[], now: Date | undefined, later?: Stop): Said {
  const where = ({ name, place }: Stop) => [name, place].filter(Boolean).join(", ");
  const then =
    later &&
    `${dayName(later.start, now ?? later.start)}, ${formatStart(later.start)}: ${later.name}`;
  if (!now) {
    const [first, ...more] = stops;
    if (!first) return { large: "Free all day" };
    const rest = more.length > 0 && `Then ${more.map(({ name }) => name).join(", ")}`;
    return { large: `${first.name} at ${formatStart(first.start)}`, small: rest || first.place };
  }
  const current = stops.find(({ start, end }) => start <= now && end > now);
  const next = stops.find(({ start }) => start > now);
  const after = next ? `${formatStart(next.start)}: ${where(next)}` : then;
  if (current) return { large: `${current.name} until ${formatStart(current.end)}`, small: after };
  if (next) return { large: `Free until ${formatStart(next.start)}`, small: where(next) };
  return { large: stops.length > 0 ? "Done for today" : "Free all day", small: then };
}

type Props = {
  /** YYYY-MM-DD */
  day: string;
  sessions: Session[];
  isLoading: boolean;
  /** Off where the page has the date already. */
  withDate?: boolean;
  className?: string;
};

/** A day as a poster: what it is like in one line, and what the person goes to as buildings on the horizon, under the sun of that hour. Today it opens Focus, which is the same on all of the screen. */
export default function DayPoster({ day, sessions, isLoading, withDate, className = "" }: Props) {
  const clockNow = useNow();
  const router = useRouter();
  const whenFree = useWhenFree();
  const { courses } = useSchedule();
  const { show } = useOpen();
  const date = fromKey(day);
  const now = dayKey(clockNow) === day ? clockNow : undefined;
  const stops = useMemo(() => stopsOn(sessions, day), [sessions, day]);
  const later = useMemo(
    () =>
      [1, 2, 3, 4, 5, 6]
        .map((ahead) => stopsOn(sessions, dayKey(addDays(fromKey(day), ahead)))[0])
        .find(Boolean),
    [sessions, day],
  );

  const isNight = !!now && skyOf(now) === "night";
  const hours = stops.map(({ start, end }) => {
    const from = hourOf(start);
    return { from, to: from + (end.getTime() - start.getTime()) / 3_600_000 };
  });
  const hour = now ? hourOf(now) : 13;
  const first = Math.min(FIRST, hour, ...hours.map(({ from }) => from)) - 0.7;
  const last = Math.max(LAST, hour, ...hours.map(({ to }) => to)) + 0.7;
  const x = (at: number) => ((at - first) / (last - first)) * 100;
  // Here the sun gets up to 73 degrees in summer.
  const up = isNight ? 46 : Math.max(-20, (now ? sunAt(now) : 34) * 1.1);

  const isAsked = !isLoading && whenFree === "nothing" && stops.length === 0;
  let said: Said = { large: "" };
  if (isAsked)
    said = { large: "Add your courses", small: "See when you're free, and what's on then" };
  else if (!isLoading && (whenFree === "known" || stops.length > 0))
    said = sayDay(stops, now, later);

  const size = said.large.length <= SHORT ? "is-short" : said.large.length > LONG ? "is-long" : "";
  const style = {
    ...paperStyle(now ? inksAt(now) : inksOfDay(date)),
    "--here": `${x(hour)}%`,
    "--up": `${up}px`,
  } as CSSProperties;

  const inside = (
    <>
      <span className="day-words">
        {withDate && <span className="day-date">{formatLongDay(date)}</span>}
        <b className={size}>{said.large}</b>
        {said.small && <span className="day-next">{said.small}</span>}
      </span>
      <span aria-hidden className="day-sky">
        {isNight ? (
          <svg viewBox="-1 -1 2 2" className="day-moon">
            <circle r="1" />
            <path d={moonPath(moonPhase(now))} />
          </svg>
        ) : (
          <i className="day-sun" />
        )}
      </span>
      <span aria-hidden className="day-horizon">
        {stops.map((stop, i) => {
          const { from, to } = hours[i]!;
          const wide = x(to) - x(from);
          const look =
            !now || stop.end > now ? (now && stop.start <= now ? "is-now" : "") : "is-over";
          return (
            <span
              key={stop.key}
              className={`day-stop ${look}`}
              style={{ left: `${x(from)}%`, width: `${wide}%` }}
            >
              <Building place={stop.place} ratio={((wide / 100) * WIDE) / TALL} />
              <b>{clock(stop.start)}</b>
            </span>
          );
        })}
      </span>
    </>
  );
  const look = `day-poster ${className}`;
  if (isAsked) {
    return (
      <button
        type="button"
        className={look}
        style={style}
        onClick={() => {
          if (numbers[0]) return show({ kind: "course", number: numbers[0] });
          askForCourses("/");
          router.push("/");
        }}
      >
        {inside}
      </button>
    );
  }
  if (!now)
    return (
      <div className={look} style={style}>
        {inside}
      </div>
    );
  return (
    <Link href="/focus" aria-label={`${said.large}. Open Focus`} className={look} style={style}>
      {inside}
    </Link>
  );
}
