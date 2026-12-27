import { type ReactNode, useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useHostColor } from "../../hooks/useHostColor";
import { formatMonthDay } from "../../utils/calendarUtils";
import { siteOf } from "../../utils/links";
import { hostStyle } from "../../utils/orgColors";
import { belongsTo, keyOf, saidYes } from "../../utils/session";
import FormModal from "../FormModal";
import Button, { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import { canGoEvery, deadlineOf, ordinal, spotsOf } from "./signUp";
import type { EventData } from "./useEvent";

/** The main button of the row, which takes the room that is left. */
export const MAIN = "min-w-0 flex-1 !px-2";

/** On the button for every date, before and after. */
const EVERY = {
  weekly: ["Go every week", "Every week"],
  other: ["Go to all dates", "All dates"],
} as const;

type Props = {
  event: EventData;
  /** What else is in the row. */
  children: ReactNode;
};

/** Going to this date, or to all of them. Where people sign up, what the host will see is said first. */
export default function Answer({ event: { session, page }, children }: Props) {
  const { go } = useCalendar();
  const { isSignedIn } = useAuth();
  const color = useHostColor()(belongsTo(session));
  // The date they signed up for while there was still a spot.
  const [hadSpot, setHadSpot] = useState<string>();
  const [isLeaving, setIsLeaving] = useState(false);
  const { going, waiting, every, repeats, guest_list: isSignUp } = session;
  const isIn = saidYes(session);
  const spots = page && spotsOf(page, session);
  const deadline = page && deadlineOf(page);
  const link = page?.signup_url;

  if (isSignUp && deadline?.isPast && !isIn) {
    return (
      <div className="mt-[18px] flex items-center gap-2">
        <p className="flex-1 text-14 font-semibold">
          Sign-ups closed {formatMonthDay(deadline.closes)}
        </p>
        {children}
      </div>
    );
  }

  const told = isSignUp && ({ guest_list: true, isFull: spots?.isFull } as const);
  const place = page?.you?.waiting ?? spots?.waiting;
  let ask = "Go";
  const isFull = isSignUp && !!spots?.isFull;
  if (isSignUp) ask = isFull ? "Join waitlist" : "Sign up";
  let label = ask;
  // "Sign in to sign up" is a riddle.
  if (!isSignedIn) label = `Sign in to ${isFull ? "join the waitlist" : "attend"}`;
  if (going) label = isSignUp ? "Signed up" : "Going";
  if (waiting) label = `On the waitlist${place ? `, ${ordinal(place)} in line` : ""}`;
  let look: "host" | "outline" | "primary" = link ? "outline" : "primary";
  if (going) look = "host";
  if (waiting) look = "outline";
  const canGoEach = page ? canGoEvery(page) : !isSignUp;

  return (
    <>
      {link && (
        <div className="mt-[18px] flex gap-2">
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className={`${buttonClass({ variant: "primary", size: "lg" })} ${MAIN}`}
          >
            <span className="truncate">Sign up on {siteOf(link)}</span>
          </a>
          {children}
        </div>
      )}
      <div className={`flex gap-2 ${link ? "mt-2" : "mt-[18px]"}`}>
        <Button
          variant={look}
          size="lg"
          className={MAIN}
          style={hostStyle(color)}
          aria-pressed={isIn}
          onClick={() => {
            setHadSpot(!isIn && spots && !spots.isFull ? keyOf(session) : undefined);
            // Someone else gets it at once.
            if (isIn && spots?.isFull) setIsLeaving(true);
            else void go({ session, going: !isIn, ...told });
          }}
        >
          {going && <Icon name="check" />}
          {label}
        </Button>
        {repeats && isSignedIn && (every || canGoEach) && (
          <Button
            variant="outline"
            size="lg"
            className="aria-pressed:bg-fill-strong aria-pressed:shadow-none"
            aria-pressed={every}
            onClick={() => void go({ session, going: !every, every: true, ...told })}
          >
            {EVERY[repeats][every ? 1 : 0]}
          </Button>
        )}
        {!link && children}
      </div>
      {isLeaving && (
        <FormModal
          title={waiting ? "Leave the waitlist?" : "Give up your spot?"}
          submit={waiting ? "Leave waitlist" : "Give up spot"}
          danger
          onFail={() => "Couldn't save your change. Try again."}
          onClose={() => setIsLeaving(false)}
          onSubmit={async () => void go({ session, going: false, ...told })}
        >
          <p>
            {waiting
              ? "If you join again, you'll be last in line."
              : `${session.title} is full. If you sign up again, you'll join the waitlist.`}
          </p>
        </FormModal>
      )}
      {waiting && hadSpot === keyOf(session) && (
        <p role="alert" className="mt-2">
          Someone else got the last spot, so you're on the waitlist.
        </p>
      )}
      {isSignUp && !isIn && (
        <p className="mt-2 text-faint">
          The hosts will see your name and email. Other students only see how many people are going.
        </p>
      )}
    </>
  );
}
