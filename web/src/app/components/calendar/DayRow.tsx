import { useCalendar } from "~/context/CalendarContext";
import { useHostColor } from "../../hooks/useOrgColors";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { addDays } from "../../utils/days";
import { openOf } from "../../utils/open";
import { hostStyle } from "../../utils/orgColors";
import { placeText } from "../../utils/places";
import { belongsTo, endOf, hasHours, type Session, startOf } from "../../utils/session";
import GoButton from "../GoButton";
import { buttonClass } from "../ui/Button";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import OpenLink from "../OpenLink";
import { courseNumber, fullName, helpName, hoursOf } from "./names";
import { useSectionName } from "./useSectionName";

/** "until 12:20 PM", or the last day of something that has no hours. */
function untilOf(sessions: Session[]) {
  const { start, end } = hoursOf(sessions);
  if (hasHours(sessions[0]!)) return end > start ? `until ${formatStart(end)}` : "";
  return end > addDays(start, 1) ? `until ${formatDay(new Date(end.getTime() - 1))}` : "";
}

type Props = {
  /** Several office hours that overlap are one row, which opens the course. */
  sessions: Session[];
  time: string;
  /** The row above starts at the same time, which is then only said to a screen reader. */
  isSameTime?: boolean;
  /** What the person goes to at that time. */
  overlap?: Session;
};

/** Something on a day: filled when the person goes. Pointing at it shows it on the calendar. */
export default function DayRow({ sessions, time, isSameTime, overlap }: Props) {
  const { point } = useCalendar();
  const colorOf = useHostColor();
  const sectionName = useSectionName();
  const session = sessions[0]!;
  const { kind, going, host_id, host, logo } = session;
  const isCourse = kind === "class" || kind === "help";
  const isOneOff = sessions.length === 1 && (kind === "help" || kind === "event");
  const canGo = isOneOff && endOf(session) > new Date();
  const name = isCourse ? fullName(sessions) : session.title;

  const until = untilOf(sessions);
  let about = kind === "class" ? sectionName(session) : host;
  if (kind === "help") about = helpName(sessions);
  if (going || !hasHours(session)) about = [about, until].filter(Boolean).join(", ");
  else if (kind === "help") about = `${about} ${until}`;
  about = about.charAt(0).toUpperCase() + about.slice(1);

  const places = new Set(sessions.map(({ location }) => placeText(location)));
  const place = !going && places.size === 1 ? [...places][0] : "";
  const second = `block ${going ? "opacity-85" : "text-muted"}`;

  return (
    <li
      className="contents"
      onMouseEnter={() => point(...sessions)}
      onMouseLeave={() => point()}
      onFocus={() => point(...sessions)}
      onBlur={() => point()}
    >
      <span className="whitespace-nowrap pt-[9px] text-xs leading-[18px] text-faint [font-stretch:90%]">
        <span className={isSameTime ? "sr-only" : ""}>{time}</span>
      </span>
      <div
        className={`flex min-w-0 items-center gap-[11px] rounded-[5px] ${going ? "host-tint pr-2.5" : "hover:bg-fill"}`}
        style={hostStyle(colorOf(belongsTo(session)))}
      >
        <OpenLink
          to={
            sessions.length > 1
              ? { kind: "course", number: courseNumber(session) }
              : openOf(session)
          }
          className="flex min-w-0 flex-1 items-center gap-[11px] rounded-[5px] py-2 pl-2.5"
        >
          {kind === "event" && !going && (
            <ClubLogo id={host_id} name={host} logo={logo} size={30} />
          )}
          <span className="min-w-0 flex-1 break-words text-[12.5px] leading-4 max-md:text-[13.5px] max-md:leading-[17px]">
            {isCourse && going && (
              <span className="num block text-[15px] leading-[17px] max-md:text-[17px] max-md:leading-[18px]">
                {courseNumber(session)}
              </span>
            )}
            {isCourse && !going && (
              <CourseNumber
                id={belongsTo(session)}
                number={courseNumber(session)}
                size={16}
                className="block"
              />
            )}
            {!isCourse && (
              <span className="block text-[13.5px] font-semibold leading-[17px] max-md:text-[15px] max-md:leading-[18px]">
                {session.title}
              </span>
            )}
            {about && <span className={second}>{about}</span>}
            {overlap ? (
              <span className="block text-now">Overlaps {fullName([overlap])}</span>
            ) : (
              place && <span className={`${second} truncate`}>{place}</span>
            )}
          </span>
        </OpenLink>
        {canGo && session.guest_list && !going && (
          <OpenLink
            to={openOf(session)}
            className={buttonClass({ variant: "go", size: "go" })}
            aria-label={`Sign up for ${name}`}
          >
            Sign up
          </OpenLink>
        )}
        {canGo && (!session.guest_list || going) && (
          // What the person goes to says so by its color. The keyboard keeps its place, and a way back.
          <span className={going ? "sr-only focus-within:not-sr-only" : "contents"}>
            <GoButton session={session} name={name} />
          </span>
        )}
      </div>
    </li>
  );
}

export const timeOf = (session: Session, day: Date) =>
  hasHours(session) ? formatStart(startOf(session) < day ? day : startOf(session)) : "All day";
