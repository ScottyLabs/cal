import { useState } from "react";
import { formatMinutes } from "../../utils/dateService";
import { useCalendar } from "~/context/CalendarContext";
import { daysOffIn } from "../../utils/academicDates";
import { formatMonthDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import { LONGEST, repeatProblem } from "../../utils/draft";
import {
  datesOf,
  describeRepeat,
  fromOpenRule,
  noRepeat,
  toOpenRule,
} from "../../utils/recurrence";
import { tooOften } from "../../utils/api/api";
import type { Plan, PlanChange } from "../../utils/api/plans";
import {
  dayName,
  freeAt,
  type Person,
  type PlanWhen,
  seriesFrom,
  type Time,
  whenProblem,
  whoIsMissing,
} from "../../utils/plan";
import FormModal from "../FormModal";
import Field, { inputClass } from "../ui/Field";
import RepeatFields, { DaysOff } from "../RepeatFields";
import WhenFields from "./WhenFields";

type Props = { onSubmit: () => Promise<void>; onClose: () => void };

export function ChooseTime({ plan, time, ...props }: Props & { plan: Plan; time: Time }) {
  const free = freeAt(plan.people, time);
  const missing = plan.people.filter((person) => !free.includes(person));
  const all = plan.people.length;
  const { academicDates } = useCalendar();
  const repeat = plan.repeats && fromOpenRule(plan.repeats, time.day, plan.timezone);
  const off = repeat && daysOffIn([datesOf(repeat, time.day)], academicDates);
  return (
    <FormModal
      title={`${dayName(time.day, plan)}, ${formatMinutes(time.from, time.to)}`}
      submit="Choose time"
      onFail={(error) => tooOften(error) ?? "Couldn't create the event. Try again."}
      {...props}
    >
      {repeat && (
        <p>
          {`${describeRepeat(repeat, time.day)}, starting ${formatMonthDay(fromKey(time.day))}.`}
          {off && ` ${repeat.skipsDaysOff ? "Skips" : "Includes"} ${off}.`}
        </p>
      )}
      <p>
        {all > 1
          ? `${plan.title} will be added to the calendars of the ${all} people who responded.`
          : `${plan.title} will be added to your calendar.`}
      </p>
      {missing.length > 0 && <p className="text-muted">{whoIsMissing(missing)}</p>}
    </FormModal>
  );
}

type ChangeProps = Omit<Props, "onSubmit"> & {
  plan: Plan;
  onSubmit: (change: PlanChange) => Promise<void>;
};

/** What it is about, and when to look for a time. Responses stay. */
export function EditPlan({ plan, onSubmit, onClose }: ChangeProps) {
  const { minutes, first_day, last_day, day_start, day_end, repeats, timezone } = plan;
  const { academicDates } = useCalendar();
  const [when, setWhen] = useState<PlanWhen>({ minutes, first_day, last_day, day_start, day_end });
  const [repeat, setRepeat] = useState(() =>
    repeats ? fromOpenRule(repeats, last_day, timezone) : noRepeat(last_day),
  );
  const [title, setTitle] = useState(plan.title);
  const [location, setLocation] = useState(plan.location);
  const [description, setDescription] = useState(plan.description);
  const last = when.last_day;
  const problem = whenProblem(when);
  const wrong = problem ? undefined : repeatProblem(repeat, last, true);
  return (
    <FormModal
      title="Edit event"
      submit="Save"
      disabled={!title.trim() || !!problem || !!wrong}
      onSubmit={() =>
        onSubmit({
          ...when,
          repeats: toOpenRule(repeat, last, timezone),
          title: title.trim(),
          location: location.trim(),
          description: description.trim(),
        })
      }
      onFail={() => "Couldn't save your changes. Try again."}
      onClose={onClose}
    >
      <Field label="Event name">
        {(control) => (
          <input
            {...control}
            autoComplete="off"
            maxLength={LONGEST.title}
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        )}
      </Field>
      <Field label="Location">
        {(control) => (
          <input
            {...control}
            autoComplete="off"
            maxLength={LONGEST.location}
            className={inputClass}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        )}
      </Field>
      <Field label="Description">
        {(control) => (
          <textarea
            {...control}
            rows={2}
            maxLength={LONGEST.description}
            className={`${inputClass} block resize-none [field-sizing:content]`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        )}
      </Field>
      <WhenFields when={when} error={problem} onChange={setWhen} />
      <RepeatFields
        repeat={repeat}
        startDate={last}
        last={last}
        problem={wrong}
        onChange={setRepeat}
      />
      <DaysOff
        off={daysOffIn(seriesFrom(repeat, when), academicDates)}
        repeat={repeat}
        onChange={setRepeat}
      />
    </FormModal>
  );
}

export function RemovePerson({ person, ...props }: Props & { person: Person }) {
  return (
    <FormModal
      title={`Remove ${person.name}?`}
      submit="Remove"
      danger
      onFail={() => `Couldn't remove ${person.name}. Try again.`}
      {...props}
    >
      <p>They can respond again with the link.</p>
    </FormModal>
  );
}

export function DeletePlan({ plan, ...props }: Props & { plan: Plan }) {
  return (
    <FormModal
      title={`Delete ${plan.title}?`}
      submit="Delete"
      danger
      onFail={() => `Couldn't delete ${plan.title}. Try again.`}
      {...props}
    >
      <p>The link will stop working, and all responses will be deleted.</p>
    </FormModal>
  );
}
