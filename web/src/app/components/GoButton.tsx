"use client";

import { useCalendar } from "~/context/CalendarContext";
import { useHostColor } from "../hooks/useHostColor";
import { formatDay } from "../utils/calendarUtils";
import { openOf } from "../utils/open";
import { hostStyle } from "../utils/orgColors";
import { belongsTo, isSignUp, type Session, startOf } from "../utils/session";
import OpenLink from "./OpenLink";
import Button, { buttonClass } from "./ui/Button";
import Icon from "./ui/Icon";

type Props = {
  session: Session;
  name: string;
  /** For what else happens then, as with another section for a week. */
  onGo?: () => void;
  /** On a page, where it is the action beside the week. */
  isLarge?: boolean;
};

/** Goes to this date, or not. With a guest list, the event says first that the host sees who comes. */
export default function GoButton({ session, name, onGo, isLarge = false }: Props) {
  const { go } = useCalendar();
  const { going, waiting } = session;
  const when = formatDay(startOf(session));
  const color = useHostColor()(belongsTo(session));
  const look = isLarge
    ? ({ variant: going ? "host" : "outline", size: "md" } as const)
    : ({ variant: going ? "quiet" : "go", size: "go" } as const);
  const height = isLarge ? "h-9" : "";

  // Leaving a waitlist is on the event, which says what place would be lost.
  if (waiting) {
    return (
      <OpenLink
        to={openOf(session)}
        aria-label={`On the waitlist for ${name}, ${when}`}
        className={
          isLarge
            ? `${buttonClass(look)} ${height}`
            : "w-[74px] flex-shrink-0 rounded py-2 text-center text-13 font-medium leading-4"
        }
      >
        On the waitlist
      </OpenLink>
    );
  }
  if (isSignUp(session) && !going) {
    return (
      <OpenLink
        to={openOf(session)}
        aria-label={`Sign up for ${name}, ${when}`}
        className={`${buttonClass(look)} ${height}`}
      >
        Sign up
      </OpenLink>
    );
  }
  return (
    <Button
      {...look}
      className={height}
      style={hostStyle(color)}
      aria-pressed={going}
      aria-label={`${going ? "Going to" : "Go to"} ${name}, ${when}`}
      onClick={onGo ?? (() => void go({ session, going: !going }))}
    >
      {going && isLarge && <Icon name="check" />}
      {going ? "Going" : "Go"}
    </Button>
  );
}
