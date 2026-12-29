import { type ReactNode, useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useToast } from "~/context/ToastContext";
import { useHostColor } from "../../hooks/useHostColor";
import { formatMonthDay } from "../../utils/calendarUtils";
import { siteOf } from "../../utils/links";
import { hostStyle } from "../../utils/orgColors";
import { belongsTo, keyOf, saidYes } from "../../utils/session";
import { focusIfWanted } from "../../utils/wanted";
import { changed } from "../../data/store";
import { saveAnswers } from "../../utils/api/calendar";
import type { Answers } from "../../utils/types";
import FormModal from "../FormModal";
import Button, { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import { quietLink } from "../ui/links";
import Questions from "./Questions";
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
  /** From the code at the door: whoever signs up with it is checked in too, also after sign-ups closed. */
  door?: string;
  /** They were checked in, which nobody takes back here. */
  isHere: boolean;
  /** What else is in the row. */
  children: ReactNode;
};

/** Going to this date, or to all of them. Where people sign up, what the host will see is said first, and what the host asks is answered. */
export default function Answer({ event: { session, page }, door, isHere, children }: Props) {
  const { go } = useCalendar();
  const { isSignedIn } = useAuth();
  const toast = useToast();
  const color = useHostColor()(belongsTo(session));
  // The date they signed up for while there was still a spot.
  const [hadSpot, setHadSpot] = useState<string>();
  const [isLeaving, setIsLeaving] = useState(false);
  const [asking, setAsking] = useState<"date" | "every" | "edit">();
  // What was just said, until the page has it.
  const [sent, setSent] = useState<{ to: string; answers: Answers }>();
  const { going, waiting, every, repeats, guest_list: isSignUp } = session;
  const isIn = isHere || saidYes(session);
  const spots = page && spotsOf(page, session);
  const deadline = page && deadlineOf(page);
  const link = page?.signup_url;

  if (isSignUp && deadline?.isPast && !isIn && !door) {
    return (
      <div className="mt-[18px] flex items-center gap-2">
        <p className="flex-1 text-14 font-semibold">
          Sign-ups closed {formatMonthDay(deadline.closes)}
        </p>
        {children}
      </div>
    );
  }

  const told = isSignUp && ({ guest_list: true, isFull: spots?.isFull, door } as const);
  const place = page?.you?.waiting ?? spots?.waiting;
  let ask = "Go";
  const isFull = isSignUp && !!spots?.isFull;
  if (isSignUp) ask = door ? "Sign up and check in" : "Sign up";
  if (isFull) ask = "Join waitlist";
  let label = ask;
  // "Sign in to sign up" is a riddle.
  if (!isSignedIn) label = `Sign in to ${isFull ? "join the waitlist" : "attend"}`;
  // They may be on the list.
  if (!isSignedIn && door) label = "Sign in to check in";
  if (going) label = isSignUp ? "Signed up" : "Going";
  if (waiting) label = `On the waitlist${place ? `, ${ordinal(place)} in line` : ""}`;
  let look: "host" | "outline" | "primary" = link ? "outline" : "primary";
  if (going) look = "host";
  if (waiting) look = "outline";
  const canGoEach = page ? canGoEvery(page) : !isSignUp;

  const questions = (isSignUp && page?.questions) || [];
  const isAsked = isSignedIn && questions.length > 0;
  const said = page?.you?.answers ?? (sent?.to === keyOf(session) ? sent.answers : undefined) ?? {};
  const edit = Object.keys(said).length > 0 ? "Edit answers" : "Add answers";
  const signUp = (isEvery: boolean, answers?: Answers) => {
    setHadSpot(!isIn && spots && !spots.isFull ? keyOf(session) : undefined);
    if (answers) setSent({ to: keyOf(session), answers });
    void go({ session, going: true, ...(isEvery && { every: true }), ...told, answers });
  };
  /** One tap too many would lose the spot and what they wrote, so it can be taken back. */
  const leave = (isEvery: boolean) => {
    const answer = { session, ...(isEvery && { every: true }) };
    void go({ ...answer, going: false, ...told });
    if (!isSignUp || waiting) return;
    toast({
      message: "You're no longer signed up",
      action: {
        label: "Undo",
        onClick: () => {
          // Someone else can have the last spot by then, and the page says so.
          setHadSpot(keyOf(session));
          void go({ ...answer, going: true, ...told, ...(isAsked && { answers: said }) });
        },
      },
    });
  };
  /** Signing up again would not give them back what they have. */
  const isLost = isSignUp && (!!spots?.isFull || !!deadline?.isPast);
  let submit = ask;
  if (asking === "every" && repeats) submit = EVERY[repeats][0];
  if (asking === "edit") submit = "Save";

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
        {isHere ? (
          <p
            role="status"
            className={`${buttonClass({ variant: "host", size: "lg" })} pointer-events-none ${MAIN}`}
            style={hostStyle(color)}
          >
            <Icon name="check" />
            You're checked in
          </p>
        ) : (
          <Button
            variant={look}
            size="lg"
            className={MAIN}
            ref={focusIfWanted(session)}
            style={hostStyle(color)}
            aria-pressed={isIn}
            onClick={() => {
              if (isIn && isLost) setIsLeaving(true);
              else if (isIn) leave(false);
              // Whoever goes every time has answered for all dates.
              else if (isAsked && !every) setAsking("date");
              else signUp(false);
            }}
          >
            {going && <Icon name="check" />}
            {label}
          </Button>
        )}
        {repeats && isSignedIn && !door && !isHere && (every || canGoEach) && (
          <Button
            variant="outline"
            size="lg"
            className="aria-pressed:bg-fill-strong aria-pressed:shadow-none"
            aria-pressed={every}
            onClick={() => {
              if (every) leave(true);
              else if (isAsked) setAsking("every");
              else signUp(true);
            }}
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
            {deadline?.isPast && "Sign-ups are closed, so you can't sign up again."}
            {!deadline?.isPast &&
              (waiting
                ? "If you join again, you'll be last in line."
                : `${session.title} is full. If you sign up again, you'll join the waitlist.`)}
          </p>
        </FormModal>
      )}
      {asking && (
        <Questions
          title={asking === "edit" ? edit : `Sign up for ${session.title}`}
          submit={submit}
          questions={questions}
          first={said}
          isEditing={asking === "edit"}
          onClose={() => setAsking(undefined)}
          onSubmit={async (answers) => {
            if (asking !== "edit") return signUp(asking === "every", answers);
            try {
              await saveAnswers(session, answers);
            } finally {
              // Also when it failed, because the questions can have changed.
              await changed("event/", "guests/");
            }
          }}
        />
      )}
      {waiting && hadSpot === keyOf(session) && (
        <p role="alert" className="mt-2">
          Someone else got the last spot, so you're on the waitlist.
        </p>
      )}
      {!isSignedIn && page?.google_url && !door && (
        <a
          href={page.google_url}
          target="_blank"
          rel="noopener noreferrer"
          className={`${buttonClass({ variant: "outline", size: "lg" })} mt-2 w-full`}
        >
          Add to Google Calendar
        </a>
      )}
      {isSignUp && !isIn && (
        <p className="mt-2 text-faint">
          {/* The calendar of someone else knows nothing of spots. */}
          {!isSignedIn && "You need to sign up to attend. "}The hosts will see your{" "}
          {questions.length > 0 ? "name, email and answers" : "name and email"}. Other students only
          see how many people are going.
        </p>
      )}
      {isIn && isAsked && !deadline?.isPast && (
        <button type="button" className={`${quietLink} mt-2`} onClick={() => setAsking("edit")}>
          {edit}
        </button>
      )}
    </>
  );
}
