import { type CSSProperties, useState } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useOpen } from "../../hooks/useOpen";
import { useHostColor } from "../../hooks/useOrgColors";
import { formatBlockHours, formatDay, formatStart } from "../../utils/calendarUtils";
import { addDays } from "../../utils/days";
import { openOf } from "../../utils/open";
import { hostStyle } from "../../utils/orgColors";
import { placeText } from "../../utils/places";
import { belongsTo, hasHours, keyOf, type Session } from "../../utils/session";
import { ClubLogo } from "../host/HostMark";
import OpenLink from "../OpenLink";
import { courseNumber, fullName, hoursOf, labelOf, shortHelp } from "./names";

type Props = {
  /** Sections at the same time are one, and so are office hours that overlap. */
  sessions: Session[];
  style?: CSSProperties;
};

/** What a session is on the calendar, however it is drawn: its color, its state, and what it opens. */
function useDrawn(sessions: Session[]) {
  const { open } = useOpen();
  const { selected, pointed, host } = useCalendar();
  const colorOf = useHostColor();
  const session = sessions[0]!;
  const keys = sessions.map(keyOf);
  const { start, end } = hoursOf(sessions);
  const hours = hasHours(session) ? formatBlockHours(start, end) : "";
  const name = fullName(sessions);
  const isSelected = !!selected && keys.includes(keyOf(selected));
  const isDimmed =
    open?.kind === "free" || (host !== undefined && host !== belongsTo(session) && !isSelected);
  const isPast = end < addDays(new Date(), 0);
  const answer = session.kind === "own" ? "" : session.going ? "going" : "not going";
  const isSeveralHelp = session.kind === "help" && sessions.length > 1;

  return {
    session,
    start,
    isSelected,
    className: `${isDimmed ? "is-dimmed" : ""} ${isPast ? "is-past" : ""}`,
    color: hostStyle(colorOf(belongsTo(session))),
    link: {
      to: isSeveralHelp
        ? ({ kind: "course", number: courseNumber(session) } as const)
        : openOf(session),
      "data-pointed": keys.some((key) => pointed.includes(key)) ? "" : undefined,
      "aria-current": isSelected ? ("true" as const) : undefined,
      "aria-label": [name, formatDay(start), hours, answer].filter(Boolean).join(", "),
      title: [name, hours].filter(Boolean).join(", "),
    },
  };
}

/** Between the hours: filled when the person goes, outlined when it is open to them, in full color when it is open. */
export default function SessionBlock({ sessions, style }: Props) {
  const { session, isSelected, className, color, link } = useDrawn(sessions);
  const { name, isNumber, note } = labelOf(sessions);
  const room = placeText(session.location);
  // Only what was outlined here before fills in, not what the person already went to.
  const [wasOpen] = useState(!session.going);
  const look = isSelected ? "host-full" : session.going ? "host-tint" : "is-open";

  return (
    <OpenLink
      {...link}
      className={`session session-block ${look} ${wasOpen && session.going ? "fills" : ""} ${className}`}
      style={{ ...color, ...style }}
    >
      {session.kind === "event" && (
        <span className="session-logo">
          <ClubLogo id={session.host_id} name={session.host} logo={session.logo} size={20} />
        </span>
      )}
      <span className="session-text">
        <strong
          className={
            isNumber
              ? "num session-number"
              : `session-title ${session.kind === "class" ? "num" : ""}`
          }
        >
          {name}
        </strong>
        {note && <span className="session-note">{note}</span>}
        {room && <span className="session-room">{room}</span>}
      </span>
    </OpenLink>
  );
}

/** A row in a month, or above the hours. */
export function SessionLine({ sessions }: Props) {
  const { session, start, isSelected, className, color, link } = useDrawn(sessions);
  const look = isSelected ? "host-full" : session.going ? "host-tint" : "is-open";
  return (
    <OpenLink {...link} className={`session session-line ${look} ${className}`} style={color}>
      <strong className="session-title">
        {session.kind === "help" || session.kind === "class" ? (
          <>
            <span className="num">{courseNumber(session)}</span> {session.section}
          </>
        ) : (
          session.title
        )}
      </strong>
      {hasHours(session) && <span className="session-time">{formatStart(start)}</span>}
    </OpenLink>
  );
}

type BracketProps = Props & {
  /** From the top of the bracket, and how far to its left. Left out where there is no room for it. */
  label?: { top: string; right: number };
};

/** Help to drop in to at any point, at the side of the day. */
export function HelpBracket({ sessions, style, label }: BracketProps) {
  const { session, className, color, link } = useDrawn(sessions);
  return (
    <OpenLink {...link} className={`bracket ${className}`} style={{ ...color, ...style }}>
      {label && (
        <span className="bracket-label" style={label}>
          <b>{courseNumber(session)}</b> <span>{shortHelp(sessions)}</span>
        </span>
      )}
    </OpenLink>
  );
}

/** What is pointed at in a list and is not on the calendar: where it would be. */
export function Ghost({ session, style }: { session: Session; style: CSSProperties }) {
  return (
    <div aria-hidden className="session session-block session-ghost" style={style}>
      <span className="session-text">
        <strong className="session-title">{session.title}</strong>
      </span>
    </div>
  );
}

