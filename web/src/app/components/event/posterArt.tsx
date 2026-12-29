import {
  clockSlice,
  hoursOf,
  POSTER_WIDTH as W,
  type PosterEvent,
  sizeOf,
} from "../../utils/poster";

type ArtProps = {
  event: PosterEvent;
  height: number;
  text: string;
  shape: string;
  paper: string;
};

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
  const isLong = sizeOf(event.title) !== "s";
  const radius = isLong ? 108 : 128;
  const x = W * (isLong ? 0.655 : 0.62);
  const y = height * (isLong ? 0.615 : 0.565);
  const length = (event.end.getTime() - event.start.getTime()) / 3_600_000;
  return (
    <>
      <circle cx={x} cy={y} r={radius} fill="none" stroke={text} strokeWidth={2.5} />
      <path d={clockSlice(hoursOf(event.start), length, x, y, radius)} fill={shape} />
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

/** The date, as large as it goes above the logo in the corner. */
function DateArt({ event, height, shape }: ArtProps) {
  const date = String(event.start.getDate());
  const isWide = date.length > 1;
  const share = sizeOf(event.title) === "s" ? 1 : 0.8;
  return (
    <text
      x={W + 14}
      y={height * 0.8}
      textAnchor="end"
      fontWeight={800}
      fontSize={(isWide ? 330 : 400) * share}
      letterSpacing={-18 * share}
      fill={shape}
      style={{ fontStretch: isWide ? "72%" : "100%" }}
    >
      {date}
    </text>
  );
}

/** Wider than a poster, because its paper can go on beside it. */
const SEA = { x: -2 * W, width: 10 * W };

/** The sky over the water at that hour: the sun on its way, or the moon. */
function SkyArt({ event, height, text, shape, paper }: ArtProps) {
  const hour = hoursOf(event.start);
  const isLong = sizeOf(event.title) !== "s";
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
      <rect {...SEA} y={water} height={height - water} fill={paper} />
      {Array.from({ length: 8 }, (_, i) => (
        <rect
          key={i}
          {...SEA}
          y={water + i * i * 2.3 + i * 4}
          height={1.5 + i * 0.35}
          fill={text}
          opacity={0.9 - i * 0.09}
        />
      ))}
      <rect {...SEA} y={height * 0.835} height={height * 0.165} fill={paper} />
    </>
  );
}

/** What is drawn on a poster, from its day and time. */
export const ART = { week: WeekArt, clock: ClockArt, date: DateArt, sky: SkyArt };
