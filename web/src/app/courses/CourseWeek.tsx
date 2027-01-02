import type { Meeting } from "./week";

const WORKDAYS = new Set([1, 2, 3, 4, 5]);
const MORNING = 8 * 60;
const EVENING = 18 * 60;
const NIGHT = 21.5 * 60;

type Props = {
  meetings: Meeting[];
  width: number;
  height: number;
  /** Between two days, and between two sections. */
  gap: number;
  line: number;
  color: string;
  /** On paper of that color, where it is drawn in the color of text. */
  isOnColor?: boolean;
  className?: string;
};

/** A course looks like its week: every section, with those of the person solid and the rest light. */
export default function CourseWeek({
  meetings,
  width,
  height,
  gap,
  line,
  color,
  isOnColor = false,
  className = "",
}: Props) {
  const days = [0, 1, 2, 3, 4, 5, 6].filter(
    (day) => WORKDAYS.has(day) || meetings.some((meeting) => meeting.days.includes(day)),
  );
  const column = (width - gap * (days.length - 1)) / days.length;
  const last = meetings.some(({ end }) => end > EVENING + 36) ? NIGHT : EVENING;
  const y = (minute: number) =>
    ((Math.min(last, Math.max(MORNING, minute)) - MORNING) / (last - MORNING)) * height;
  const hasChosen = meetings.some(({ chosen }) => chosen);

  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={className}
    >
      {days.map((day, i) => {
        // Sections at the same time are one, and a chosen one is drawn over the others.
        const times = new Map<string, Meeting>();
        for (const meeting of meetings) {
          const key = `${meeting.start}/${meeting.end}`;
          if (meeting.days.includes(day) && (meeting.chosen || !times.has(key)))
            times.set(key, meeting);
        }
        return (
          <g key={day} transform={`translate(${(i * (column + gap)).toFixed(2)} 0)`}>
            <rect
              width={column}
              height={height}
              className={isOnColor ? "opacity-[.13]" : "fill-fill"}
              fill={isOnColor ? "currentColor" : undefined}
            />
            {[...times].map(([key, { start, end, chosen }]) => (
              <rect
                key={key}
                y={Math.min(y(start), height - 2.5)}
                width={column}
                height={Math.max(2.5, y(end) - y(start) - line)}
                fill={isOnColor ? "currentColor" : color}
                opacity={chosen || !hasChosen ? 1 : 0.34}
              />
            ))}
          </g>
        );
      })}
    </svg>
  );
}
