import { type ReactNode, useId, useState } from "react";
import type { Draft } from "../../utils/draft";
import { choose, describeRepeat, type Repeat } from "../../utils/recurrence";
import RepeatFields from "../RepeatFields";
import Switch from "../ui/Switch";
import { LINK } from "./Host";

const ROW = "border-t border-line";

function Label({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <span className="py-2.5">
      <b className="block font-semibold">{title}</b>
      {children && <span className="block text-13 text-muted">{children}</span>}
    </span>
  );
}

type RepeatProps = {
  repeat: Repeat;
  /** As it is saved. */
  first: Repeat;
  startDate: string;
  error?: string;
  onChange: (repeat: Repeat) => void;
};

/** On is every week. Anything else is one step further. */
function RepeatOption({ repeat, first, startDate, error, onChange }: RepeatProps) {
  const [isChanging, setIsChanging] = useState(false);
  const { choice } = repeat;
  const isOn = choice !== "none";
  return (
    <div className={ROW}>
      <Switch
        label={<Label title={isOn && choice !== "weekly" ? "Repeats" : "Repeat weekly"} />}
        checked={isOn}
        onChange={(on) => {
          setIsChanging(false);
          onChange(choose(repeat, on ? "weekly" : "none", startDate));
        }}
      />
      {!isOn && first.choice !== "none" && (
        <p className="-mt-2 pb-2.5 text-13 text-muted">Only the first date will be kept.</p>
      )}
      {isOn && (isChanging || error) && (
        <div className="pb-3">
          <RepeatFields repeat={repeat} startDate={startDate} error={error} onChange={onChange} />
        </div>
      )}
      {isOn && !isChanging && !error && (
        <p className="-mt-2 flex justify-between gap-3 pb-2.5 text-13 text-muted">
          {describeRepeat(repeat, startDate)}
          <button type="button" className={LINK} onClick={() => setIsChanging(true)}>
            Edit
          </button>
        </p>
      )}
    </div>
  );
}

type Props = {
  draft: Draft;
  first: Draft;
  errors: { repeat?: string; description?: string };
  /** Who sees the guest list. */
  hostName?: string;
  onChange: (change: Partial<Draft>) => void;
};

export default function DraftOptions({ draft, first, errors, hostName, onChange }: Props) {
  const id = useId();
  const { repeat, when, guestList, description } = draft;
  return (
    <div className="mt-4">
      {repeat ? (
        when.startDate && (
          <RepeatOption
            repeat={repeat}
            first={first.repeat!}
            startDate={when.startDate}
            error={errors.repeat}
            onChange={(next) => onChange({ repeat: next })}
          />
        )
      ) : (
        <p className={`${ROW} py-2.5 text-muted`}>
          This event's repeat schedule can only be edited in its original calendar.
        </p>
      )}
      <div className={ROW}>
        <Switch
          label={
            <Label title="Guest list">
              Ask guests to sign up with their name and email. Only{" "}
              {hostName ? `people who manage ${hostName}` : "you"} can see the list.
            </Label>
          }
          checked={guestList}
          onChange={(on) => onChange({ guestList: on })}
        />
        {first.guestList && !guestList && (
          <p className="-mt-2 pb-2.5 text-13 text-muted">
            You'll lose the list, and can't turn it back on while people are going.
          </p>
        )}
      </div>
      <div className={`${ROW} py-2.5`}>
        <textarea
          aria-label="Description"
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description && id}
          placeholder="Add a description"
          className="block min-h-[60px] w-full resize-none bg-transparent [field-sizing:content] placeholder:text-faint max-md:text-16"
          value={description}
          onChange={(e) => onChange({ description: e.target.value })}
        />
        {errors.description && (
          <p id={id} className="mt-1 text-now">
            {errors.description}
          </p>
        )}
      </div>
    </div>
  );
}
