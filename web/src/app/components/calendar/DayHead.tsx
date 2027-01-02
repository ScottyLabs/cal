import { useCalendar } from "~/context/CalendarContext";
import { formatDay } from "../../utils/calendarUtils";
import { dayKey } from "../../utils/days";
import type { Session } from "../../utils/session";
import { ClubLogo } from "../host/HostMark";
import { DayOfWeek } from "./DayNumber";
import { sessionsOn } from "./placement";

const LOGOS = 4;

type Props = {
  day: Date;
  now: Date;
  /** Everything on campus. */
  sessions: Session[];
  /** Whether the day in view is marked: it is what the panel is about. */
  isShown: boolean;
  onDay: (day: Date) => void;
};

/** The date, and who holds something on campus that day. Shows the day beside the calendar. */
export default function DayHead({ day, now, sessions, isShown, onDay }: Props) {
  const inView = useCalendar().day;
  const events = sessionsOn(sessions, day).filter(({ kind }) => kind === "event");
  const hosts = [...new Map(events.map((event) => [event.host_id, event])).values()];
  // The number of the others has room in place of the last one.
  const shown = hosts.length > LOGOS ? LOGOS - 1 : LOGOS;
  const isPast = dayKey(day) < dayKey(now);
  const count = `${events.length} ${events.length === 1 ? "event" : "events"} on campus`;

  return (
    <button
      type="button"
      aria-label={[formatDay(day), events.length > 0 ? count : ""].filter(Boolean).join(", ")}
      aria-current={isShown && dayKey(day) === inView ? "date" : undefined}
      className="day-head"
      onClick={() => onDay(day)}
    >
      <DayOfWeek date={day} isPast={isPast} size="text-24 leading-[26px]" />
      {hosts.length > 0 && (
        <span className={`day-logos ${isPast ? "opacity-40" : ""}`}>
          {hosts.slice(0, shown).map(({ host_id, host, logo }) => (
            <ClubLogo key={host_id} id={host_id} name={host} logo={logo} size={18} />
          ))}
          {hosts.length > shown && <span className="ml-0.5">+{hosts.length - shown}</span>}
        </span>
      )}
    </button>
  );
}
