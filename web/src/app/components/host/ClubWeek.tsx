import { useHostColor } from "../../hooks/useHostColor";
import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import { busyIn, dayName, WEEKDAYS } from "../../utils/courseWeek";
import { addDays, dayKey } from "../../utils/days";
import { inLanes } from "../../utils/lanes";
import { openOf } from "../../utils/open";
import { hostStyle } from "../../utils/orgColors";
import { endOf, keyOf, type Session, startOf } from "../../utils/session";
import OpenLink from "../OpenLink";
import HostWeek, { BusyTimes, hourHeight, hoursAround, placeAt } from "./HostWeek";

/** In minutes. Without an end, or a short one, there is still room for the title. */
const SHORTEST = 30;
/** Shorter ones have no room for their hours. */
const ROOM_FOR_HOURS = 80;

type Props = {
  orgId: number;
  sunday: Date;
  /** What the club holds that week, at a time. */
  events: Session[];
  /** Everything else that week. */
  others: Session[];
};

/** How many lines of a title are whole in a block, above its hours if it has them. */
function titleLines(minutes: number, hours: number) {
  const height = (minutes / 60) * hourHeight(hours) - 8;
  return Math.max(1, Math.floor((height - (minutes > ROOM_FOR_HOURS ? 16 : 0)) / 16));
}

/** A week of a club, with what the person has then in gray. */
export default function ClubWeek({ orgId, sunday, events, others }: Props) {
  const color = useHostColor()(orgId);
  const viewer = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const busy = busyIn(viewer, others);
  const times = events.map((session) => {
    const start = startOf(session).getHours() * 60 + startOf(session).getMinutes();
    const minutes = (endOf(session).getTime() - startOf(session).getTime()) / 60_000;
    const length = Math.max(SHORTEST, minutes);
    // What goes on after midnight ends at the bottom of its day.
    return { session, start, end: Math.min(24 * 60, start + length) };
  });
  const { from, to } = hoursAround(times, { from: 12, to: 20 });
  const today = dayKey(new Date());

  return (
    <HostWeek
      size="page"
      from={from}
      to={to}
      style={hostStyle(color)}
      days={WEEKDAYS.map((day, index) => {
        const date = addDays(sunday, index);
        return {
          name: dayName(day),
          date,
          isToday: dayKey(date) === today,
          isPast: dayKey(date) < today,
          children: (
            <>
              <BusyTimes busy={busy.filter((other) => other.day === day)} from={from} to={to} />
              {inLanes(
                times.filter(({ session }) => dayKey(startOf(session)) === dayKey(date)),
              ).map(({ item: { session, ...time }, lane, lanes }) => {
                const hours = formatBlockHours(startOf(session), endOf(session));
                return (
                  <OpenLink
                    key={keyOf(session)}
                    to={openOf(session)}
                    aria-label={`${session.title}, ${formatDay(date)}, ${hours}${session.going ? ", going" : ""}${session.waiting ? ", on the waitlist" : ""}`}
                    className={`week-block ${session.going ? "is-yours" : ""}`}
                    style={placeAt(time, from, {
                      "--lane": lane,
                      "--lanes": lanes,
                      "--help": 0,
                      "--title-lines": titleLines(time.end - time.start, to - from),
                    })}
                  >
                    <span className="week-title">{session.title}</span>
                    {time.end - time.start > ROOM_FOR_HOURS && (
                      <span className="week-time">{hours}</span>
                    )}
                  </OpenLink>
                );
              })}
            </>
          ),
        };
      })}
    />
  );
}
