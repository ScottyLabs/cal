import type { CSSProperties, ReactNode } from "react";
import "~/styles/host.css";
import type { Span } from "../../utils/lanes";

export type Size = "panel" | "page";
type WeekDay = {
  /** "Mon" */
  name: string;
  /** Of one week, where the week is not every week. */
  date?: Date;
  isToday?: boolean;
  isPast?: boolean;
  children: ReactNode;
};

/** Where something is in a week that starts `from` hours after midnight. */
export const placeAt = ({ start, end }: Span, from: number, more: Record<string, number> = {}) =>
  ({ "--at": start / 60 - from, "--length": (end - start) / 60, ...more }) as CSSProperties;

/** From the first hour of these to the last, and at least from `least.from` to `least.to`. */
export function hoursAround(spans: Span[], least: { from: number; to: number }) {
  const from = Math.min(least.from, ...spans.map(({ start }) => Math.floor(start / 60)));
  const to = Math.max(least.to, ...spans.map(({ end }) => Math.ceil(end / 60)));
  return { from, to: Math.min(24, to) };
}

/** In pixels, of a large week with this many. */
export const hourHeight = (hours: number) => Math.max(34, Math.min(46, 560 / hours));

type Props = {
  /** A map for the panel, large on a page. */
  size: Size;
  days: WeekDay[];
  /** Hours after midnight. */
  from: number;
  to: number;
  /** With the color of the host. */
  style: CSSProperties;
};

/** The days of a week next to each other, with their hours. */
export default function HostWeek({ size, days, from, to, style }: Props) {
  const isLarge = size === "page";
  const count = to - from;
  // The first line of a large week is under the names of the days, and a map has room for every second hour.
  const hours = Array.from({ length: count }, (_, i) => i).filter((i) =>
    isLarge ? i > 0 : i % 2 === 0,
  );
  const name = (hour: number) => `${hour % 12 || 12}${isLarge ? (hour < 12 ? " AM" : " PM") : ""}`;
  return (
    <div
      className={`week ${isLarge ? "week-large" : ""}`}
      style={
        {
          ...style,
          "--days": days.length,
          "--hours": count,
          ...(isLarge && { "--hour": `${hourHeight(count)}px` }),
        } as CSSProperties
      }
    >
      <span />
      {days.map(({ name, date, isToday }) => (
        <span key={name} aria-hidden className={`week-day-name ${isToday ? "is-today" : ""}`}>
          {name} {date && <b>{date.getDate()}</b>}
        </span>
      ))}
      <div aria-hidden className="week-hours">
        {hours.map((hour) => (
          <span key={hour} className="week-hour" style={{ "--at": hour } as CSSProperties}>
            {name(from + hour)}
          </span>
        ))}
      </div>
      {days.map(({ name, isPast, children }) => (
        <div key={name} className={`week-day ${isPast ? "has-passed" : ""}`}>
          {children}
        </div>
      ))}
    </div>
  );
}

/** In minutes. A shorter one is not as high as its name. */
const ROOM_FOR_NAME = 40;

type BusyProps = {
  busy: (Span & { name: string })[];
  /** What has a label of its own at the side of that day. */
  help?: Span[];
  from: number;
  to: number;
};

/** What else the person goes to on a day, in gray behind what the host holds. It has its name where nothing else does. */
export function BusyTimes({ busy, help, from, to }: BusyProps) {
  const isAlone = (time: Span) =>
    [...busy, ...(help ?? [])].filter(({ start, end }) => start < time.end && end > time.start)
      .length === 1;
  return busy
    .map((time) => ({
      start: Math.max(time.start, from * 60),
      end: Math.min(time.end, to * 60),
      name: time.name,
      isNamed: isAlone(time),
    }))
    .filter(({ start, end }) => start < end)
    .map((time) => (
      <div
        key={`${time.name} ${time.start}`}
        aria-hidden
        className="week-busy"
        style={placeAt(time, from)}
      >
        {time.end - time.start >= ROOM_FOR_NAME && time.isNamed && <span>{time.name}</span>}
      </div>
    ));
}
