import { type CSSProperties, useState } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useOpen } from "../../hooks/useOpen";
import { useHostColor } from "../../hooks/useHostColor";
import { formatBlockHours, formatDay, formatStart } from "../../utils/calendarUtils";
import { campusNow } from "../../utils/clock";
import { addDays } from "../../utils/days";
import { hyphenated } from "../../utils/helpers";
import { openOf } from "../../utils/open";
import { hostStyle } from "../../utils/orgColors";
import { placeText } from "../../utils/places";
import { shortSection } from "../../utils/sections";
import { belongsTo, hasHours, isHeldBy, keyOf, type Session } from "../../utils/session";
import { ClubLogo } from "../host/HostMark";
import OpenLink from "../OpenLink";
import { courseNumber, fullName, helpName, hoursOf, sectionsOf, shortHelp } from "./names";
import { useSectionName } from "./useSectionName";
import { useIsPointed } from "../../hooks/usePointed";

type Props = {
  /** Sections at the same time are one, and so are office hours that overlap. */
  sessions: Session[];
  style?: CSSProperties;
};

function answerOf({ kind, canceled, going, waiting }: Session) {
  if (canceled) return "canceled";
  if (kind === "own") return "";
  if (waiting) return "on the waitlist";
  return going ? "going" : "";
}

/** What a session is on the calendar, however it is drawn: its color, its state, and what it opens. */
function useDrawn(sessions: Session[], name = fullName(sessions), day?: Date) {
  const { open } = useOpen();
  const { selected, host } = useCalendar();
  const isPointed = useIsPointed(sessions);
  const colorOf = useHostColor();
  const session = sessions[0]!;
  const keys = sessions.map(keyOf);
  const { start, end } = hoursOf(sessions);
  const hours = hasHours(session) ? formatBlockHours(start, end) : "";
  const isSelected = !!selected && keys.includes(keyOf(selected));
  const isDimmed =
    open?.kind === "free" || (host !== undefined && !isHeldBy(session, host) && !isSelected);
  const isPast = end < addDays(campusNow(), 0);
  const answer = answerOf(session);
  const isSeveralHelp = session.kind === "help" && sessions.length > 1;

  return {
    session,
    start,
    end,
    look: isSelected ? "host-full" : session.going ? "host-tint" : "is-open",
    canceled: session.canceled ? "is-canceled" : "",
    dimmed: isDimmed ? "is-dimmed" : "",
    past: isPast ? "is-past" : "",
    color: hostStyle(colorOf(belongsTo(session))),
    link: {
      to: isSeveralHelp
        ? ({ kind: "course", number: courseNumber(session) } as const)
        : openOf(session),
      "data-pointed": isPointed ? "" : undefined,
      "aria-current": isSelected ? ("true" as const) : undefined,
      "aria-label": [name, formatDay(day ?? start), hours, answer].filter(Boolean).join(", "),
      title: [name, hours].filter(Boolean).join(", "),
    },
  };
}

/** A name, and one for the narrowest blocks. */
const Name = ({ long, short }: { long: string; short: string }) => (
  <>
    <span className="session-long">{long}</span>
    <span className="session-short">{short}</span>
  </>
);

/** Letters of "DH A302E". */
const CODE = 8;

/** Between the hours: filled when the person goes, outlined when it is open to them, in full color when it is open. `height` is in pixels. */
export default function SessionBlock({ sessions, style, height }: Props & { height: number }) {
  const sectionName = useSectionName();
  const [own] = sessions;
  // Their own class is called as it is written on it: "Lecture 1".
  const isOwnClass = sessions.length === 1 && own!.kind === "class" && (own!.going || own!.every);
  const asWritten = isOwnClass ? `${courseNumber(own!)} ${sectionName(own!)}` : undefined;
  const { session, start, end, look, canceled, dimmed, past, color, link } = useDrawn(
    sessions,
    asWritten,
  );
  const { kind, going } = session;
  // Only what was outlined here before fills in, not what the person already went to.
  const [wasOpen] = useState(!going);

  let name = hyphenated(session.title);
  let shortName = "";
  let note = "";
  // Beside another block there is only room for "Lec 2".
  let shortNote = "";
  let room = "";
  if (kind === "help") {
    name = courseNumber(session);
    note = helpName(sessions);
  } else if (isOwnClass) {
    name = courseNumber(session);
    note = sectionName(session);
    shortNote = session.section!;
    room = placeText(session.location);
    // A class of 50 minutes has two lines, enough for "Lec 5, BH A51" but not for the name of a hall.
    if (height < 52 && room && room.length <= CODE)
      [note, room] = [`${session.section}, ${room}`, ""];
    if (height < 52) room = "";
  } else if (kind === "class") {
    name = sectionsOf(sessions).join(", ");
    shortName = shortSection(name);
    // The hours at the side say which half of the day it is.
    note = formatBlockHours(start, end).replaceAll(/ [AP]M/g, "");
  } else if (session.canceled) {
    note = "Canceled";
  } else if (session.waiting) {
    note = "On the waitlist";
  } else if (height > 40) {
    note = placeText(session.location);
  }
  const isCourse = kind === "class" || kind === "help";
  const lines = {
    "--lines": Math.max(1, Math.floor((height - (note ? 20 : 6) - (room ? 15 : 0)) / 15)),
    "--narrow-lines": Math.max(1, Math.floor((height - 4) / 15)),
  } as CSSProperties;

  return (
    <OpenLink
      {...link}
      className={`session session-block ${look} ${wasOpen && going ? "fills" : ""} ${canceled} ${dimmed} ${past}`}
      style={{ ...color, ...lines, ...style, height }}
    >
      {kind === "event" && (
        <span className="session-logo">
          <ClubLogo id={session.host_id} name={session.host} logo={session.logo} size={20} />
        </span>
      )}
      <span className="session-text">
        <strong
          className={
            isCourse ? `num session-number ${shortName ? "" : "session-course"}` : "session-title"
          }
        >
          {shortName ? <Name long={name} short={shortName} /> : <bdi>{name}</bdi>}
        </strong>
        {height > 30 && note && <span className="session-note">{note}</span>}
        {room && <span className="session-note">{room}</span>}
        {height > 30 && shortNote && (
          <span className="session-short-note">
            <Name long={shortNote} short={shortSection(shortNote)} />
          </span>
        )}
      </span>
    </OpenLink>
  );
}

/** A row in a month, or above the hours. `day`: the one it is on, of several. */
export function SessionLine({ sessions, day }: Props & { day: Date }) {
  const { session, start, look, canceled, dimmed, past, color, link } = useDrawn(
    sessions,
    undefined,
    day,
  );
  return (
    <OpenLink
      {...link}
      className={`session session-line ${look} ${canceled} ${dimmed} ${past}`}
      style={color}
    >
      <strong className="session-title">
        {session.kind === "help" || session.kind === "class" ? (
          <>
            <span className="num">{courseNumber(session)}</span> {session.section}
          </>
        ) : (
          <bdi>{session.title}</bdi>
        )}
      </strong>
      {hasHours(session) && <span className="session-time">{formatStart(start)}</span>}
    </OpenLink>
  );
}

type BracketProps = Props & {
  /** In pixels from the top of the bracket and from its right. Left out where there is no room for it. */
  label?: { top: number; right: number };
};

/** Help to drop in to at any point, at the side of the day. */
export function HelpBracket({ sessions, style, label }: BracketProps) {
  const { session, dimmed, past, color, link } = useDrawn(sessions);
  return (
    <OpenLink {...link} className={`bracket ${dimmed} ${past}`} style={{ ...color, ...style }}>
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
