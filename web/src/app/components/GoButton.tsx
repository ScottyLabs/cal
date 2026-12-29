"use client";

import { useCalendar } from "~/context/CalendarContext";
import { useHostColor } from "../hooks/useHostColor";
import { formatDay } from "../utils/calendarUtils";
import { openOf } from "../utils/open";
import { hostStyle } from "../utils/orgColors";
import { belongsTo, isClosed, isSignUp, type Session, startOf } from "../utils/session";
import { focusIfWanted } from "../utils/wanted";
import OpenLink from "./OpenLink";
import Button, { buttonClass } from "./ui/Button";

type Props = {
  session: Session;
  name: string;
  /** For what else happens then, as with another section for a week. */
  onGo?: () => void;
};

/** Goes to this date, or not. Where people sign up, the event does that: it says first that the host sees who comes, and that a spot would be lost. */
export default function GoButton({ session, name, onGo }: Props) {
  const { go } = useCalendar();
  const { going, waiting } = session;
  const when = formatDay(startOf(session));
  const color = useHostColor()(belongsTo(session));
  const look = { variant: going ? "host" : "go", size: "pill" } as const;

  // Leaving a waitlist is on the event, which says what place would be lost.
  if (waiting) {
    return (
      <OpenLink
        to={openOf(session)}
        aria-label={`On the waitlist for ${name}, ${when}`}
        className="block w-[74px] rounded py-2 text-center text-13 font-medium leading-4"
      >
        On the waitlist
      </OpenLink>
    );
  }
  if (isClosed(session)) return null;
  // Where they sign up elsewhere, the event leads there. Whoever did says so with "Go", also there.
  const isElsewhere = !!session.signup_url && !going && !session.hosting;
  if (isSignUp(session) || isElsewhere) {
    return (
      <OpenLink
        to={openOf(session)}
        aria-label={`${going ? "Signed up" : "Sign up"} for ${name}, ${when}`}
        className={buttonClass(look)}
        style={hostStyle(color)}
      >
        {going ? "Signed up" : "Sign up"}
      </OpenLink>
    );
  }
  return (
    <Button
      ref={focusIfWanted(session)}
      {...look}
      style={hostStyle(color)}
      aria-pressed={going}
      aria-label={`${going ? "Going to" : "Go to"} ${name}, ${when}`}
      onClick={onGo ?? (() => void go({ session, going: !going }))}
    >
      {going ? "Going" : "Go"}
    </Button>
  );
}
