"use client";

import { useCalendar } from "~/context/CalendarContext";
import { formatDay } from "../utils/calendarUtils";
import { openOf } from "../utils/open";
import { type Session, startOf } from "../utils/session";
import OpenLink from "./OpenLink";
import Button, { buttonClass } from "./ui/Button";

type Props = {
  session: Session;
  name: string;
  /** Not going to this one any more, as with another section for a week. */
  insteadOf?: Session;
  /** On a page, where it is the action beside the week. */
  isLarge?: boolean;
};

/** Goes to this date, or not. With a guest list, the event says first that the host sees who comes. */
export default function GoButton({ session, name, insteadOf, isLarge = false }: Props) {
  const { go } = useCalendar();
  const when = formatDay(startOf(session));
  const look = isLarge
    ? ({ variant: session.going ? "neutral" : "outline" } as const)
    : ({ variant: session.going ? "quiet" : "go", size: "go" } as const);
  if (session.guest_list && !session.going) {
    return (
      <OpenLink
        to={openOf(session)}
        aria-label={`Sign up for ${name}, ${when}`}
        className={buttonClass(look)}
      >
        Sign up
      </OpenLink>
    );
  }
  return (
    <Button
      {...look}
      aria-pressed={session.going}
      aria-label={`${session.going ? "Going to" : "Go to"} ${name}, ${when}`}
      onClick={() =>
        void go(...(insteadOf ? [{ session: insteadOf, going: false }] : []), {
          session,
          going: !session.going,
        })
      }
    >
      {session.going ? "Going" : "Go"}
    </Button>
  );
}
