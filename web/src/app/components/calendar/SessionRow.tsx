"use client";

import type { ReactNode } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useHostColor } from "../../hooks/useHostColor";
import { campusNow } from "../../utils/clock";
import { type Open, openOf } from "../../utils/open";
import { whereText } from "../../utils/places";
import { belongsTo, overAt, hostNames, keyOf, type Session, titleOf } from "../../utils/session";
import { lastDayOf, movedFrom } from "../event/times";
import GoButton from "../GoButton";
import Row from "../ui/Row";
import { fullName } from "./names";
import { point, useIsPointed } from "../../hooks/usePointed";

type Props = {
  /** Several at one time are one row, which is about the first. */
  sessions: Session[];
  /** What tells the rows apart: see Row. */
  when?: ReactNode;
  mark?: ReactNode;
  title?: ReactNode;
  /** What the button calls it, where the title does not. */
  name?: string;
  to?: Open;
  /** Under the title. Its place and host when left out. */
  children?: ReactNode;
  /** What the person goes to at that time. Said while they do not go to this, and on a day. */
  overlap?: Session;
  /** See GoButton. */
  onGo?: () => void;
  /** Off where the calendar would not show it afterwards. */
  canGo?: boolean;
  /** On a day, which looks like the calendar: what is filled has no "Going". The keyboard keeps its place, and a way back. */
  isOnDay?: boolean;
};

/** Something at a time, in any list: filled when the person goes. Pointing at it shows it on the calendar. */
export default function SessionRow(props: Props) {
  const { sessions, name, overlap, onGo, canGo = true, isOnDay, ...row } = props;
  const { selected } = useCalendar();
  const isPointed = useIsPointed(sessions);
  const colorOf = useHostColor();
  const session = sessions[0]!;
  const { going, canceled } = session;
  const isSelected = !!selected && sessions.some((one) => keyOf(one) === keyOf(selected));
  const lastDay = lastDayOf(session);
  const moved = sessions.length === 1 && movedFrom(session);
  const {
    title = canceled ? <s>{titleOf(session)}</s> : titleOf(session),
    children = [whereText(session), hostNames(session)].filter(Boolean).join(", "),
  } = row;

  return (
    <Row
      to={openOf(session)}
      {...row}
      title={title}
      fill={going ? colorOf(belongsTo(session)) : undefined}
      isOpen={isPointed || isSelected}
      onMouseEnter={() => point(...sessions)}
      onMouseLeave={() => point()}
      onFocus={() => point(...sessions)}
      onBlur={() => point()}
      end={
        canGo &&
        !canceled &&
        overAt(session) > campusNow() && (
          <span
            className={going && isOnDay ? "sr-only has-[:focus-visible]:not-sr-only" : "contents"}
          >
            <GoButton
              session={session}
              name={name ?? (typeof title === "string" ? title : titleOf(session))}
              onGo={onGo}
            />
          </span>
        )
      }
    >
      {children}
      {canceled && <span className="block font-semibold text-now">Canceled</span>}
      {moved && <span className="block font-semibold text-now">{moved}</span>}
      {lastDay && <span className="block">Until {lastDay}</span>}
      {overlap && (isOnDay || !going) && (
        <span className="block text-now">Overlaps {fullName([overlap])}</span>
      )}
    </Row>
  );
}
