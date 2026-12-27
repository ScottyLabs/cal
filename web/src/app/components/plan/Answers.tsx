import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCalendar } from "~/context/CalendarContext";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { formatMinutes } from "../../utils/dateService";
import { fromKey, timeOn } from "../../utils/days";
import { changePlan, chooseTime, deleteAnswer, deletePlan, type Plan } from "../../utils/api/plans";
import { pathOf, planPath } from "../../utils/open";
import {
  bestTimes,
  daysOf,
  freeAt,
  hasAnswered,
  type Person,
  type PlanWhen,
  type Time,
  whoIsMissing,
} from "../../utils/plan";
import { type Clock, clockOf, toInstant } from "../../utils/when";
import { LINK } from "../event/Host";
import { useShareLink } from "../event/useShare";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import FreeHours from "./FreeHours";
import { ChangeDates, ChooseTime, DeletePlan, RemovePerson } from "./PlanDialogs";

const minutesOf = ({ time }: Clock) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

type PersonProps = {
  person: Person;
  /** The time that is pointed at or chosen. */
  time?: Time;
  when: PlanWhen;
  onEdit: () => void;
  onRemove?: () => void;
};

function PersonRow({ person, time, when, onEdit, onRemove }: PersonProps) {
  const { is_you: isYou, name, has_classes: hasClasses } = person;
  const isMissing = !!time && freeAt([person], time).length === 0;
  const { day_start: from, day_end: to } = when;
  // Of the chosen time, or without one of all that is asked now.
  const times = time ? [time] : daysOf(when).map((day) => ({ day, from, to }));
  const isKnown = times.every((one) => hasAnswered(person, one));
  let note = "";
  if (!hasClasses) note = "No classes added";
  if (isMissing) note = "Not free";
  if (!isKnown)
    note = `${isYou ? "You haven't" : "Hasn't"} answered for ${time ? "this time" : "these days"} yet`;
  return (
    <li className="flex min-h-[35px] items-center gap-3 max-md:min-h-11">
      <span className={`min-w-0 flex-1 truncate ${isMissing ? "text-muted" : "font-semibold"}`}>
        {isYou ? "You" : name}
      </span>
      {note && <span className="flex-shrink-0 text-muted">{note}</span>}
      {isYou && (
        <button type="button" className={LINK} onClick={onEdit}>
          Edit
        </button>
      )}
      {onRemove && !isYou && (
        <Button
          variant="faint"
          size="icon"
          className="-mr-2 !h-[30px] !w-[30px] max-md:!h-10 max-md:!w-10"
          aria-label={`Remove ${name}`}
          onClick={onRemove}
        >
          <Icon name="close" size={14} />
        </Button>
      )}
    </li>
  );
}

type Props = {
  token: string;
  plan: Plan;
  reload: () => Promise<void>;
  onEdit: () => void;
};

type Dialog = { choose: Time } | { remove: Person } | "dates" | "delete";

/** When everyone is free, and beside it the best times and who answered. Whoever asks chooses one of them. */
export default function Answers({ token, plan, reload, onEdit }: Props) {
  const { refresh, goTo } = useCalendar();
  const router = useRouter();
  const { label, share } = useShareLink(plan.title, planPath(token));
  const [picked, setPicked] = useState<Time>();
  const [pointed, setPointed] = useState<Time>();
  const [dialog, setDialog] = useState<Dialog>();
  const { people, timezone, is_yours: isYours } = plan;

  const now = clockOf(new Date().toISOString(), timezone);
  const best = bestTimes(people, plan, { day: now.date, from: minutesOf(now) });
  const isPossible =
    !!picked &&
    picked.day >= plan.first_day &&
    picked.day <= plan.last_day &&
    picked.from >= plan.day_start &&
    picked.to <= plan.day_end &&
    picked.to - picked.from === plan.minutes;
  const chosen = isPossible ? picked : isYours ? best[0] : undefined;
  const isSame = (time: Time) => time.day === chosen?.day && time.from === chosen.from;

  const looked = pointed ?? chosen;
  const missing = chosen ? people.filter((p) => !freeAt(people, chosen).includes(p)) : [];
  // In more than a week there are two Thursdays.
  const isLong = daysOf(plan).length > 7;

  const dayOf = (day: string) =>
    isLong
      ? formatDay(fromKey(day))
      : fromKey(day).toLocaleDateString("en-US", { weekday: "long" });
  const choose = async ({ day, from }: Time) => {
    const start = toInstant({ date: day, time: clock(from) }, timezone);
    const { event_id: id, key } = await chooseTime(token, start);
    refresh();
    goTo(fromKey(day));
    router.replace(pathOf({ kind: "event", id, key })!);
  };
  const close = () => setDialog(undefined);

  return (
    <>
      <div className="plan-days">
        <FreeHours
          when={plan}
          people={people}
          chosen={chosen}
          onChoose={setPicked}
          onPoint={setPointed}
        />
      </div>
      <aside className="plan-aside">
        {people.length > 1 ? (
          <>
            <h2 className="title">Best times</h2>
            {best.length === 0 && (
              <p className="mt-2 text-muted">
                No time works for more than one person.
                {isYours && " Try other dates."}
              </p>
            )}
            <ul className="mt-3 divide-y divide-line border-y border-line empty:hidden">
              {best.map((time) => (
                <li key={`${time.day}/${time.from}`} className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-pressed={isSame(time)}
                    className="min-w-0 flex-1 py-2.5 text-left"
                    onClick={() => setPicked(time)}
                    onMouseEnter={() => setPointed(time)}
                    onMouseLeave={() => setPointed(undefined)}
                  >
                    <b className="block text-15 font-semibold">
                      {dayOf(time.day)}, {formatMinutes(time.from, time.to)}
                    </b>
                    <span className={time.missing.length === 0 ? "font-medium" : "text-muted"}>
                      {whoIsMissing(time.missing)}
                    </span>
                  </button>
                  {isYours && (
                    <Button
                      variant="go"
                      size="go"
                      aria-label={`Choose ${dayOf(time.day)}, ${formatMinutes(time.from, time.to)}`}
                      onClick={() => {
                        setPicked(time);
                        setDialog({ choose: time });
                      }}
                    >
                      Choose
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <h2 className="title">{isYours ? "Share the link" : "1 response so far"}</h2>
            <p className="mt-1.5 text-muted">
              The best times will appear here once more people respond.
            </p>
          </>
        )}
        {isYours && people.length < 2 && (
          <div className="mt-4 flex">
            <Button variant="primary" size="lg" className="flex-1" onClick={share}>
              {label}
            </Button>
          </div>
        )}
        {chosen && isYours && (
          <>
            <div className="mt-4 flex">
              <Button
                variant={people.length < 2 ? "outline" : "primary"}
                size="lg"
                className="flex-1"
                onClick={() => setDialog({ choose: chosen })}
              >
                Choose {formatDay(fromKey(chosen.day)).split(",")[0]},{" "}
                {formatStart(timeOn(fromKey(chosen.day), chosen.from))}
              </Button>
            </div>
            {!best.some(isSame) && people.length > 1 && (
              <p className="mt-2 text-muted">{whoIsMissing(missing)}</p>
            )}
          </>
        )}
        <h3 className="heading mt-8">
          {people.length === 1 ? "1 person" : `${people.length} people`}
        </h3>
        <ul className="mt-1.5 divide-y divide-line border-y border-line empty:hidden">
          {people.map((person) => (
            <PersonRow
              key={person.id}
              person={person}
              time={looked}
              when={plan}
              onEdit={onEdit}
              onRemove={isYours ? () => setDialog({ remove: person }) : undefined}
            />
          ))}
        </ul>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-3">
          {!people.some((person) => person.is_you) && (
            <button type="button" className={LINK} onClick={onEdit}>
              Add your availability
            </button>
          )}
          {(people.length > 1 || !isYours) && (
            <button type="button" className={LINK} onClick={share}>
              {label}
            </button>
          )}
          {isYours && (
            <>
              <button type="button" className={LINK} onClick={() => setDialog("dates")}>
                Change dates
              </button>
              <button type="button" className={LINK} onClick={() => setDialog("delete")}>
                Delete
              </button>
            </>
          )}
        </p>
      </aside>

      {typeof dialog === "object" && "choose" in dialog && (
        <ChooseTime
          plan={plan}
          time={dialog.choose}
          onSubmit={() => choose(dialog.choose)}
          onClose={close}
        />
      )}
      {typeof dialog === "object" && "remove" in dialog && (
        <RemovePerson
          person={dialog.remove}
          onSubmit={async () => {
            await deleteAnswer(token, dialog.remove.id);
            await reload();
          }}
          onClose={close}
        />
      )}
      {dialog === "dates" && (
        <ChangeDates
          plan={plan}
          onSubmit={async (when) => {
            await changePlan(token, when);
            await reload();
          }}
          onClose={close}
        />
      )}
      {dialog === "delete" && (
        <DeletePlan
          plan={plan}
          onSubmit={async () => {
            await deletePlan(token);
            router.push("/");
          }}
          onClose={close}
        />
      )}
    </>
  );
}
