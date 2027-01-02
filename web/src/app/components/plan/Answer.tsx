import { useEffect, useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useOwnEvents } from "~/context/GoogleContext";
import { useSchedule } from "~/context/ScheduleContext";
import { weeksOf } from "../../data/weeks";
import { ApiError } from "../../utils/api/api";
import { deleteAnswer, type Plan, saveAnswer } from "../../utils/api/plans";
import { daysOf, isBusyIn, mark, type Marks, type Span } from "../../utils/plan";
import { isUndecided } from "../../utils/sections";
import { hasHours, type Session } from "../../utils/session";
import { useSetup } from "../../utils/setup";
import { clockOf } from "../../utils/when";
import { quietLink } from "../ui/links";
import Button from "../ui/Button";
import MarkHours from "./MarkHours";
import { useUnsavedGuard } from "../../hooks/useUnsavedGuard";
import { addDays, dayKey, fromKey } from "../../utils/days";
import { inTab } from "../../utils/kept";
import { planPath } from "../../utils/open";

const HALF = 30;
const MIDNIGHT = 24 * 60;

/** The half hours of these events in the days and hours that are asked about. When the event repeats, only of those that do too. */
function timesOf(sessions: Session[], plan: Plan) {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return sessions
    .filter((one) => one.going && hasHours(one) && (!plan.repeats || one.repeats))
    .flatMap(({ start, end }) => {
      const [from, to] = [clockOf(start, plan.timezone), clockOf(end, plan.timezone)];
      return daysOf(plan).flatMap((day): { day: string; span: Span }[] => {
        if (day < from.date || day > to.date) return [];
        const first = day === from.date ? minutes(from.time) : 0;
        const last = day === to.date ? minutes(to.time) : MIDNIGHT;
        const span: Span = [
          Math.max(plan.day_start, Math.floor(first / HALF) * HALF),
          Math.min(plan.day_end, Math.ceil(last / HALF) * HALF),
        ];
        return span[0] < span[1] ? [{ day, span }] : [];
      });
    });
}

type Props = {
  token: string;
  plan: Plan;
  /** Without what was not saved, or once it is. */
  onDone: () => void;
  reload: () => Promise<void>;
};

/** Someone says when they are free: their classes are filled in, and they mark what else is in the way. */
export default function Answer({ token, plan, onDone, reload }: Props) {
  const { user, dbUser } = useAuth();
  const gcalEvents = useOwnEvents(
    weeksOf(plan.first_day, dayKey(addDays(fromKey(plan.last_day), 1))),
  );
  const { courses } = useSchedule();
  const { step, go: setUp } = useSetup();
  const isSettingUp = !!step;
  const { marked, skips, taken, has_classes: hasClasses } = plan.you;
  const saved: Marks = { busy: marked ?? {}, skips };
  // A session can end before they are saved, or the page is loaded again.
  const slot = `${planPath(token)}:${user?.sub ?? ""}`;
  const [marks, setMarks] = useState<Marks>(() => ({
    ...saved,
    ...(JSON.parse(inTab.get(slot) ?? "{}") as Partial<Marks>),
  }));
  const isUnsaved = JSON.stringify(marks) !== JSON.stringify(saved);
  useEffect(() => {
    if (isUnsaved) inTab.set(slot, JSON.stringify(marks));
    else inTab.remove(slot);
  }, [slot, isUnsaved, marks]);
  const guard = useUnsavedGuard(isUnsaved, {
    title: "Discard changes?",
    isHere: () => window.location.pathname === planPath(token),
    onDiscard: () => setMarks(saved),
  });
  const [status, setStatus] = useState<"open" | "saving" | { problem: string }>("open");
  const hasAnswered = marked !== null;
  const others = plan.people.filter((person) => !person.is_you).length;

  const google = timesOf(gcalEvents, plan).filter(
    ({ day, span }) => !isBusyIn(marks, taken, day, span),
  );

  const send = async (save: () => Promise<unknown>) => {
    setStatus("saving");
    try {
      await save();
      inTab.remove(slot);
      await reload();
      onDone();
    } catch (error) {
      console.error("Failed to save when the person is free", error);
      const isFull = error instanceof ApiError && !!error.answer?.error?.includes("answered");
      setStatus({
        problem: isFull
          ? "This link has reached its limit of 50 responses."
          : "Couldn't save your availability. Try again.",
      });
    }
  };

  const filledIn = hasClasses && (
    <b className="font-semibold text-ink">Your classes are filled in. </b>
  );
  // The classes of a course are only known with its section.
  const isMissing = courses.some(isUndecided);

  return (
    <>
      <p className="mb-3 text-muted md:hidden">
        {filledIn}
        {hasClasses
          ? "Tap a class you can miss, and any other times you can't make. Hold and drag to mark more."
          : "Tap times you can't make, or hold and drag."}
      </p>
      <div className="plan-days">
        <MarkHours when={plan} taken={taken} marks={marks} onChange={setMarks} />
      </div>
      {/* Someone new adds their courses first, beside the page. */}
      <aside className={`plan-aside ${isSettingUp ? "md:hidden" : ""}`}>
        <h2 className="heading max-md:hidden">When are you free?</h2>
        <p className="mt-2 text-muted max-md:hidden">
          {filledIn}
          {hasClasses
            ? "Click a class you can miss, and drag over any other times you can't make."
            : "Drag over times you can't make."}
        </p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-3 empty:hidden">
          {(!hasClasses || isMissing) && (
            <button type="button" className={quietLink} onClick={() => setUp("add")}>
              {isMissing ? "Choose your sections" : "Add your courses"}
            </button>
          )}
          {google.length > 0 && (
            <button
              type="button"
              className={quietLink}
              onClick={() =>
                setMarks(
                  google.reduce(
                    (all, { day, span }) =>
                      mark(all, { taken, when: plan }, { days: [day], span, isBusy: true }),
                    marks,
                  ),
                )
              }
            >
              Add events from Google Calendar
            </button>
          )}
        </p>
        <div className="plan-action mt-4 flex gap-2">
          <Button
            variant="primary"
            size="lg"
            className="flex-1"
            disabled={status === "saving"}
            onClick={() => void send(() => saveAnswer(token, marks))}
          >
            {hasAnswered ? "Save" : "Send response"}
          </Button>
          {hasAnswered && (
            <Button
              variant="outline"
              size="lg"
              onClick={() => {
                inTab.remove(slot);
                onDone();
              }}
            >
              Cancel
            </Button>
          )}
        </div>
        {typeof status === "object" && (
          <p role="alert" className="mt-2 text-now">
            {status.problem}
          </p>
        )}
        {!hasAnswered && (
          <p className="mt-2 text-faint">
            People with this link can see your name and when you're free, but not your classes.
          </p>
        )}
        {hasAnswered && dbUser && (
          <button
            type="button"
            className={`${quietLink} mt-4`}
            onClick={() =>
              void send(async () => {
                await deleteAnswer(token, dbUser.id);
                setMarks({ busy: {}, skips: {} });
              })
            }
          >
            Remove my response
          </button>
        )}
        {!hasAnswered && others > 0 && (
          <button type="button" className={`${quietLink} mt-5`} onClick={onDone}>
            {others === 1 ? "See 1 response" : `See ${others} responses`}
          </button>
        )}
      </aside>
      {guard}
    </>
  );
}
