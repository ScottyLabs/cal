import { useState } from "react";
import { formatMinutes } from "../../utils/dateService";
import { formatDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import { tooOften } from "../../utils/api/api";
import type { Plan } from "../../utils/api/plans";
import {
  freeAt,
  type Person,
  type PlanWhen,
  type Time,
  whenProblem,
  whoIsMissing,
} from "../../utils/plan";
import FormModal from "../FormModal";
import WhenFields from "./WhenFields";

type Props = { onSubmit: () => Promise<void>; onClose: () => void };

export function ChooseTime({ plan, time, ...props }: Props & { plan: Plan; time: Time }) {
  const free = freeAt(plan.people, time);
  const missing = plan.people.filter((person) => !free.includes(person));
  const all = plan.people.length;
  return (
    <FormModal
      title={`${formatDay(fromKey(time.day))}, ${formatMinutes(time.from, time.to)}`}
      submit="Choose time"
      onFail={(error) => tooOften(error) ?? "Couldn't create the event. Try again."}
      {...props}
    >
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
  onSubmit: (when: PlanWhen) => Promise<void>;
};

export function ChangeDates({ plan, onSubmit, onClose }: ChangeProps) {
  const { minutes, first_day, last_day, day_start, day_end } = plan;
  const [when, setWhen] = useState<PlanWhen>({ minutes, first_day, last_day, day_start, day_end });
  const problem = whenProblem(when);
  return (
    <FormModal
      title="Change dates"
      submit="Save"
      disabled={!!problem}
      onSubmit={() => onSubmit(when)}
      onFail={() => "Couldn't save the dates. Try again."}
      onClose={onClose}
    >
      <WhenFields when={when} error={problem} onChange={setWhen} />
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
