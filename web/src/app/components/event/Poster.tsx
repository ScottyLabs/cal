import type { ReactNode } from "react";
import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import {
  clockSlice,
  hoursOf,
  POSTER_WIDTH as W,
  type PosterEvent,
  posterStyle,
} from "../../utils/poster";

type ArtProps = { event: PosterEvent; height: number; text: string; shape: string; paper: string };

/** The week, with its hours marked. */
function WeekArt({ event, height, text, shape }: ArtProps) {
  const top = height * 0.36;
  const bottom = height * 0.8;
  const column = (W - 40) / 7;
  const y = (hour: number) => top + ((hour - 8) / 16) * height * 0.52;
  const from = Math.max(top, y(hoursOf(event.start)));
  const until = y(hoursOf(event.start) + (event.end.getTime() - event.start.getTime()) / 3_600_000);
  return (
    <>
      {[0, 1, 2, 3, 4, 5, 6].map((day) => (
        <rect
          key={day}
          x={20 + (day + 0.5) * column - 1}
          y={top}
          width={2}
          height={bottom - top}
          fill={text}
          opacity={0.5}
        />
      ))}
      <rect
        x={20 + event.start.getDay() * column + 3}
        y={Math.min(from, bottom - 20)}
        width={column - 6}
        height={Math.max(20, Math.min(bottom, until) - from)}
        fill={shape}
      />
    </>
  );
}

/** A clock, showing when and for how long. */
function ClockArt({ event, height, text, shape }: ArtProps) {
  const isLong = event.title.length > 22;
  const radius = isLong ? 108 : 128;
  const x = W * (isLong ? 0.655 : 0.62);
  const y = height * (isLong ? 0.615 : 0.565);
  const length = (event.end.getTime() - event.start.getTime()) / 3_600_000;
  return (
    <>
      <path d={clockSlice(hoursOf(event.start), length, x, y, radius)} fill={shape} />
      <circle cx={x} cy={y} r={radius} fill="none" stroke={text} strokeWidth={2.5} />
      {Array.from({ length: 12 }, (_, hour) => (
        <line
          key={hour}
          x1={x + radius - 12}
          x2={x + radius}
          y1={y}
          y2={y}
          stroke={text}
          strokeWidth={2.5}
          transform={`rotate(${hour * 30} ${x} ${y})`}
        />
      ))}
    </>
  );
}

/** The date, as large as it goes. */
function DateArt({ event, height, shape }: ArtProps) {
  const date = String(event.start.getDate());
  const isWide = date.length > 1;
  return (
    <text
      x={W + 14}
      y={height * 0.835}
      textAnchor="end"
      fontWeight={800}
      fontSize={isWide ? 330 : 400}
      letterSpacing={-18}
      fill={shape}
      style={{ fontStretch: isWide ? "72%" : "100%" }}
    >
      {date}
    </text>
  );
}

/** The sky over the water at that hour: the sun on its way, or the moon. */
function SkyArt({ event, height, text, shape, paper }: ArtProps) {
  const hour = hoursOf(event.start);
  const isLong = event.title.length > 22;
  const isNight = hour >= 18 || hour < 6;
  const day = Math.sin(Math.max(0, Math.min(1, (hour - 6) / 13)) * Math.PI);
  const x = W * 0.66;
  const water = height * 0.68;
  const y = water - (isNight ? 0.2 : day * (isLong ? 0.14 : 0.2)) * height;
  const radius = isNight ? 70 : isLong ? 74 : 92;
  return (
    <>
      <circle cx={x} cy={y} r={radius} fill={shape} />
      {isNight && <circle cx={x - 32} cy={y - 14} r={radius - 4} fill={paper} />}
      <rect y={water} width={W} height={height - water} fill={paper} />
      {Array.from({ length: 8 }, (_, i) => (
        <rect
          key={i}
          y={water + i * i * 2.3 + i * 4}
          width={W}
          height={1.5 + i * 0.35}
          fill={text}
          opacity={0.9 - i * 0.09}
        />
      ))}
      <rect y={height * 0.835} width={W} height={height * 0.165} fill={paper} />
    </>
  );
}

const ART = { week: WeekArt, clock: ClockArt, date: DateArt, sky: SkyArt };

type Props = {
  event: PosterEvent;
  /** In the corner: the logo of a club, the number of a course. */
  mark?: ReactNode;
  /** Off where the title is next to it. */
  withTitle?: boolean;
  /** Fills its box, for the page of an event. */
  tall?: boolean;
  className?: string;
};

/** A poster made from the day and time of an event. Its text is hidden from screen readers, so say it next to it. */
export default function Poster({
  event,
  mark,
  withTitle = true,
  tall = false,
  className = "",
}: Props) {
  const { kind, paper, text, shape } = posterStyle(event);
  const height = tall ? 620 : 500;
  const Art = ART[kind];
  const { title, start, end, allDay } = event;
  const size = title.length > 44 ? "poster-xl" : title.length > 22 ? "poster-l" : "";
  return (
    <span
      aria-hidden
      className={`poster ${tall ? "poster-tall" : ""} ${className}`}
      style={{ background: paper, color: text }}
    >
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="xMidYMid slice">
        <Art event={event} height={height} text={text} shape={shape} paper={paper} />
      </svg>
      {withTitle && <span className={`poster-title ${size}`}>{title}</span>}
      <span className="poster-date">
        {formatDay(start)}
        {!allDay && <span className="block">{formatBlockHours(start, end)}</span>}
      </span>
      {mark && <span className="poster-mark">{mark}</span>}
    </span>
  );
}
