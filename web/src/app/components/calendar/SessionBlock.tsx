import type { CSSProperties } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useHostColor } from "../../hooks/useOrgColors";
import { useOpen } from "../../hooks/useOpen";
import { openOf } from "../../utils/open";
import { formatBlockHours, formatDay, formatStart } from "../../utils/calendarUtils";
import {
  belongsTo,
  endOf,
  hasHours,
  keyOf,
  nameOf,
  type Session,
  startOf,
  titleOf,
} from "../../utils/session";
import { isPlace } from "../LocationLink";

type Props = {
  /** Sections at the same time are one block. */
  sessions: Session[];
  /** `strip` is help at the side of a day, `line` a row in a month or above the hours. */
  shape: "block" | "strip" | "line";
  style?: CSSProperties;
};

const names = (sessions: Session[]) =>
  [titleOf(sessions[0]!), ...sessions.slice(1).map(({ section }) => section)].join(", ");

/** One thing on the calendar: solid when the person goes, outlined when it is open to them. calendar.css derives its colors from --org. */
export default function SessionBlock({ sessions, shape, style }: Props) {
  const { show } = useOpen();
  const { selected, pointed, host } = useCalendar();
  const colorOf = useHostColor();
  const session = sessions[0]!;
  const keys = sessions.map(keyOf);
  const start = startOf(session);
  const hours = hasHours(session) ? formatBlockHours(start, endOf(session)) : "";
  const title = names(sessions);
  const isOwn = session.kind === "own";
  const isBeside = host !== undefined && host !== belongsTo(session);
  // A class is known by its number and a club meeting by its title, which rarely says whose it is.
  const second =
    session.kind === "event" && session.host !== session.title
      ? `${formatStart(start)}, ${session.host}`
      : hours;

  return (
    <button
      type="button"
      data-keys={keys.join(" ")}
      className={`session session-${shape} ${session.going ? "is-going" : "is-open"} ${isBeside ? "is-beside" : ""}`}
      style={{ "--org": colorOf(belongsTo(session)), ...style } as CSSProperties}
      aria-label={[
        title,
        formatDay(start),
        hours,
        isOwn ? "" : session.going ? "going" : "not going",
      ]
        .filter(Boolean)
        .join(", ")}
      aria-current={selected && keys.includes(keyOf(selected)) ? "true" : undefined}
      data-pointed={keys.some((key) => pointed.includes(key)) ? "" : undefined}
      title={[title, hours].filter(Boolean).join(", ")}
      onClick={() => show(openOf(session))}
    >
      {shape === "strip" ? (
        <span className="session-title">{nameOf(session)}</span>
      ) : shape === "line" ? (
        <>
          <span className="session-title">{title}</span>
          {hours && <span className="session-time">{formatStart(start)}</span>}
        </>
      ) : (
        <>
          <span className="session-title">{title}</span>
          <span className="session-time">{second}</span>
          {session.location && isPlace(session.location) && (
            <span className="session-place">{session.location}</span>
          )}
        </>
      )}
    </button>
  );
}
