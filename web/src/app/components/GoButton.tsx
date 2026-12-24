"use client";

import { useCalendar } from "~/context/CalendarContext";
import { formatDay } from "../utils/calendarUtils";
import { type Session, startOf } from "../utils/session";
import Button from "./ui/Button";

/** Goes to this date, or not. */
export default function GoButton({ session, name }: { session: Session; name: string }) {
  const { go } = useCalendar();
  return (
    <Button
      variant={session.going ? "quiet" : "go"}
      size="go"
      aria-pressed={session.going}
      aria-label={`${session.going ? "Going to" : "Go to"} ${name}, ${formatDay(startOf(session))}`}
      onClick={() => void go({ session, going: !session.going })}
    >
      {session.going ? "Going" : "Go"}
    </Button>
  );
}
