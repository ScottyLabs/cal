import { type CSSProperties, useMemo } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useDraft } from "~/context/DraftContext";
import { useOpen } from "../../hooks/useOpen";
import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import { dayKey, fromKey, minutesOn, shareOfWeek, timeOn } from "../../utils/days";
import { keyOf, type Session } from "../../utils/session";
import OpenLink from "../OpenLink";
import { Skeleton } from "../ui/States";
import { type Free, freeOn } from "./free";
import { useHours } from "./hours";
import { isOpenHelp, layoutDay } from "./placement";
import Shading from "./Shading";
import SessionBlock, { Ghost, HelpBracket } from "./SessionBlock";
import { usePointed } from "../../hooks/usePointed";

/** From one bracket to the next, and between them and the blocks. */
const LANE = 6;
const GAP = 3;
const HALF_HOUR = 30;

/** Until it is known what is on: shapes like the classes of a week, from Sunday. */
const LOADING: Free[][] = [
  [],
  [
    { start: 600, end: 680 },
    { start: 780, end: 830 },
  ],
  [
    { start: 570, end: 650 },
    { start: 840, end: 920 },
  ],
  [
    { start: 600, end: 680 },
    { start: 780, end: 830 },
  ],
  [
    { start: 570, end: 650 },
    { start: 840, end: 920 },
  ],
  [{ start: 660, end: 710 }],
  [],
];

function FreeTime({ day, free }: { day: Date; free: Free }) {
  const { between } = useHours();
  const hours = formatBlockHours(timeOn(day, free.start), timeOn(day, free.end));
  return (
    // Not in the way of the Tab key: the day beside the calendar has the same.
    <OpenLink
      to={{ kind: "free", day: dayKey(day), ...free }}
      tabIndex={-1}
      className="free-time"
      style={between(free)}
      aria-label={`Free ${hours}, ${formatDay(day)}`}
    >
      <span>Free {hours.replaceAll(/ [AP]M/g, "")}</span>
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
  failed: boolean;
  /** How many things can be side by side. */
  most: number;
  onDay: (day: Date) => void;
};

/** What is pointed at in a list and is not on the calendar. */
function Ghosts({ day, shown, all, most }: Pick<Props, "day" | "shown" | "all" | "most">) {
  const { between } = useHours();
  const pointed = usePointed();
  const ghosts = all.filter(
    (session) => pointed.includes(keyOf(session)) && !shown.includes(session),
  );
  const { blocks } = layoutDay(ghosts, day, { most, selected: ghosts[0] && keyOf(ghosts[0]) });
  return blocks.map(({ sessions, ...time }) => (
    <Ghost key={keyOf(sessions[0]!)} session={sessions[0]!} style={between(time)} />
  ));
}

/** The hours of one day. */
export default function DayColumn(props: Props) {
  const { day, now, shown, all, isLoading, failed, most, onDay } = props;
  const { down, between } = useHours();
  const { open } = useOpen();
  const { block, freeTimes, place } = useDraft();
  const { host, selected } = useCalendar();
  const key = dayKey(day);
  const selectedKey = selected && keyOf(selected);
  const hasShading = !!freeTimes;
  const { blocks, brackets } = useMemo(() => {
    // Office hours step aside for the shading.
    const drawn = hasShading ? shown.filter((session) => !isOpenHelp(session)) : shown;
    return layoutDay(drawn, fromKey(key), { most, host, selected: selectedKey });
  }, [shown, key, most, host, selectedKey, hasShading]);
  const isWriting = open?.kind === "draft" && !!block && !block.allDay;
  const free = isLoading || failed || isWriting ? [] : freeOn(all, day, now);
  const chosen = open?.kind === "free" && open.day === key ? open : undefined;

  return (
    <div role="group" aria-label={formatDay(day)} aria-busy={isLoading} className="day-column">
      {isLoading && shown.length === 0 && (
        <div className="arrives">
          {(LOADING[day.getDay()] ?? []).map(({ start, end }) => (
            <div key={start} className="absolute left-px right-0.5" style={between({ start, end })}>
              <Skeleton className="h-full !bg-fill" />
            </div>
          ))}
        </div>
      )}
      {freeTimes && <Shading times={freeTimes} day={day} />}
      {isWriting && (
        // A click moves the event being written there. The keyboard has the fields of its form.
        <div
          aria-hidden
          className="absolute inset-0 cursor-cell"
          onClick={(e) => {
            const from = e.clientY - e.currentTarget.getBoundingClientRect().top;
            const start = Math.floor(from / down(HALF_HOUR)) * HALF_HOUR;
            const length = minutesOn(block.start, block.end) - minutesOn(block.start, block.start);
            place({ start: timeOn(day, start), end: timeOn(day, start + length) });
          }}
        />
      )}
      {free.map((slot) => (
        <FreeTime key={slot.start} day={day} free={slot} />
      ))}
      {chosen && (
        <div aria-hidden className="free-time is-chosen" style={between(chosen)}>
          <span>
            Free{" "}
            {formatBlockHours(timeOn(day, chosen.start), timeOn(day, chosen.end)).replaceAll(
              / [AP]M/g,
              "",
            )}
          </span>
        </div>
      )}
      {blocks.map(({ sessions, start, end, left, width, lanes, isMore }) => {
        const room = `(100% - ${lanes ? lanes * LANE + GAP : 0}px)`;
        const place = {
          "--at": shareOfWeek(timeOn(day, start)),
          top: down(start) + 1,
          left: `calc(${room} * ${left} + 1px)`,
          width: `calc(${room} * ${width} - 3px)`,
        } as CSSProperties;
        const height = down(end - start) - 2;
        return isMore ? (
          <button
            key={`more/${keyOf(sessions[0]!)}`}
            type="button"
            aria-label={`${sessions.length} more, ${formatDay(day)}`}
            className="session session-block session-more is-open"
            style={{ ...place, height }}
            onClick={() => onDay(day)}
          >
            <span className="session-text">+{sessions.length}</span>
          </button>
        ) : (
          <SessionBlock
            key={keyOf(sessions[0]!)}
            sessions={sessions}
            style={place}
            height={height}
          />
        );
      })}
      {brackets.map(({ sessions, lane, label, start, end }) => (
        <HelpBracket
          key={keyOf(sessions[0]!)}
          sessions={sessions}
          style={
            {
              "--at": shareOfWeek(timeOn(day, start)),
              top: down(start) + 2,
              height: down(end - start) - 4,
              right: lane * LANE + 2,
            } as CSSProperties
          }
          label={label && { top: down(label.at), right: label.clears * LANE + 1 }}
        />
      ))}
      <Ghosts day={day} shown={shown} all={all} most={most} />
    </div>
  );
}
