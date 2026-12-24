import { useMemo } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useOpen } from "../../hooks/useOpen";
import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import { dayKey, timeOn } from "../../utils/days";
import { keyOf, type Session } from "../../utils/session";
import OpenLink from "../OpenLink";
import { type Free, freeOn } from "./free";
import { layoutDay } from "./placement";
import SessionBlock, { Ghost, HelpBracket } from "./SessionBlock";

/** From the top of the grid, whose hours have the height --hour. */
export const down = (minutes: number) => `calc(${minutes / 60} * var(--hour))`;

const between = ({ start, end }: Free) => ({ top: down(start), height: down(end - start) });

/** The step between two brackets, as in calendar.css. */
const LANE = 6;

function FreeTime({ day, free }: { day: Date; free: Free }) {
  const hours = formatBlockHours(timeOn(day, free.start), timeOn(day, free.end));
  return (
    // Not in the way of the Tab key: the day beside the calendar lists the same.
    <OpenLink
      to={{ kind: "free", day: dayKey(day), ...free }}
      tabIndex={-1}
      className="free-time"
      style={between(free)}
      aria-label={`Free ${hours}, ${formatDay(day)}`}
    >
      <span>Free {hours}</span>
    </OpenLink>
  );
}

type Props = {
  day: Date;
  now: Date;
  /** What is on the calendar. */
  shown: Session[];
  /** With the rest of campus. */
  all: Session[];
  isLoading: boolean;
  /** How many things can be side by side. */
  most: number;
  onDay: (day: Date) => void;
};

/** The hours of one day. */
export default function DayColumn({ day, now, shown, all, isLoading, most, onDay }: Props) {
  const { open } = useOpen();
  const { host, pointed } = useCalendar();
  const key = dayKey(day);
  const { blocks, brackets } = useMemo(
    () => layoutDay(shown, day, { most, host }),
    [shown, key, most, host],
  );
  const free = isLoading ? [] : freeOn(all, day, now);
  const chosen = open?.kind === "free" && open.day === key ? open : undefined;
  const ghosts = layoutDay(
    all.filter((session) => pointed.includes(keyOf(session)) && !shown.includes(session)),
    day,
    { most },
  ).blocks;

  return (
    <div role="group" aria-label={formatDay(day)} className="day-column">
      {free.map((slot) => (
        <FreeTime key={slot.start} day={day} free={slot} />
      ))}
      {chosen && (
        <div aria-hidden className="free-time is-chosen" style={between(chosen)}>
          <span>Free {formatBlockHours(timeOn(day, chosen.start), timeOn(day, chosen.end))}</span>
        </div>
      )}
      {blocks.map(({ sessions, left, width, lanes, isMore, ...time }) => {
        const place = {
          top: `calc(${down(time.start)} + 1px)`,
          height: `calc(${down(time.end - time.start)} - 2px)`,
          left: `calc((100% - ${lanes * LANE}px) * ${left} + 1px)`,
          width: `calc((100% - ${lanes * LANE}px) * ${width} - 3px)`,
        };
        return isMore ? (
          <button
            key={`more/${keyOf(sessions[0]!)}`}
            type="button"
            aria-label={`${sessions.length} more, ${formatDay(day)}`}
            className="session session-block session-more is-open"
            style={place}
            onClick={() => onDay(day)}
          >
            <span className="session-text">+{sessions.length}</span>
          </button>
        ) : (
          <SessionBlock key={keyOf(sessions[0]!)} sessions={sessions} style={place} />
        );
      })}
      {brackets.map(({ sessions, lane, label, ...time }) => (
        <HelpBracket
          key={keyOf(sessions[0]!)}
          sessions={sessions}
          style={{ ...between(time), right: lane * LANE + 1 }}
          label={label && { top: down(label.at), right: label.clears * LANE + 1 }}
        />
      ))}
      {ghosts.map(({ sessions, ...time }) => (
        <Ghost key={keyOf(sessions[0]!)} session={sessions[0]!} style={between(time)} />
      ))}
    </div>
  );
}
