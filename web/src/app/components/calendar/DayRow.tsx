import { useCalendar } from "~/context/CalendarContext";
import { useHostColor } from "../../hooks/useOrgColors";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { addDays } from "../../utils/days";
import { openOf } from "../../utils/open";
import { hostStyle } from "../../utils/orgColors";
import { placeText } from "../../utils/places";
import { sectionName } from "../../utils/sections";
import { belongsTo, endOf, hasHours, type Session, startOf, titleOf } from "../../utils/session";
import { GoButton } from "../EventRow";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import OpenLink from "../OpenLink";
import { courseNumber, fullName, helpName, hoursOf } from "./names";

/** "Lec 2, until 12:20 PM" */
function whatAndUntil(sessions: Session[]) {
  const session = sessions[0]!;
  const { start, end } = hoursOf(sessions);
  let what = session.host;
  if (session.kind === "class") what = sectionName(session.section!);
  if (session.kind === "help") what = helpName(sessions);
  let until = "";
  if (hasHours(session)) until = end > start ? `until ${formatStart(end)}` : "";
  else if (end > addDays(start, 1)) until = `until ${formatDay(new Date(end.getTime() - 1))}`;
  const text = [what, until].filter(Boolean).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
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
  const session = sessions[0]!;
  const { kind, going, host_id, host, logo } = session;
  const isCourse = kind === "class" || kind === "help";
  const room = placeText(session.location);
  // A guest list needs more words than a row has room for.
  const needsPage = session.guest_list && !going;
  const canGo = sessions.length === 1 && (kind === "help" || kind === "event") && !needsPage;

  return (
    <li
      className="contents"
      onMouseEnter={() => point(...sessions)}
      onMouseLeave={() => point()}
      onFocus={() => point(...sessions)}
      onBlur={() => point()}
    >
      <span className="pt-[9px] text-xs leading-[18px] text-faint">
        <span className={isSameTime ? "sr-only" : ""}>{time}</span>
      </span>
      <div
        className={`flex min-w-0 items-center gap-2 rounded-[5px] pr-2 ${going ? "host-tint" : "hover:bg-fill"}`}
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
              <span className="num block text-[15px] leading-[17px] max-md:text-[17px]">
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
            <span className={`block ${going ? "opacity-90" : "text-muted"}`}>
              {whatAndUntil(sessions)}
            </span>
            {overlap ? (
              <span className="block text-now">Overlaps {titleOf(overlap)}</span>
            ) : (
              room && <span className={`block ${going ? "opacity-90" : "text-muted"}`}>{room}</span>
            )}
          </span>
        </OpenLink>
        {canGo && endOf(session) > new Date() && (
          <GoButton session={session} name={kind === "help" ? fullName(sessions) : session.title} />
        )}
      </div>
    </li>
  );
}

export const timeOf = (session: Session, day: Date) =>
  hasHours(session) ? formatStart(startOf(session) < day ? day : startOf(session)) : "All day";
