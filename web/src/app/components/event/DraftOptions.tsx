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
      {children && <span className="block text-[12.5px] text-muted">{children}</span>}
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
        label={<Label title={isOn && choice !== "weekly" ? "Repeats" : "Every week"} />}
        checked={isOn}
        onChange={(on) => {
          setIsChanging(false);
          onChange(choose(repeat, on ? "weekly" : "none", startDate));
        }}
      />
      {!isOn && first.choice !== "none" && (
        <p className="-mt-2 pb-2.5 text-[12.5px] text-muted">Only the first date stays.</p>
      )}
      {isOn && (isChanging || error) && (
        <div className="pb-3">
          <RepeatFields repeat={repeat} startDate={startDate} error={error} onChange={onChange} />
        </div>
      )}
      {isOn && !isChanging && !error && (
        <p className="-mt-2 flex justify-between gap-3 pb-2.5 text-[12.5px] text-muted">
          {describeRepeat(repeat, startDate)}
          <button type="button" className={LINK} onClick={() => setIsChanging(true)}>
            Change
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
          It repeats in a way that can only be changed in the calendar it came from.
        </p>
      )}
      <div className={ROW}>
        <Switch
          label={
            <Label title="Guest list">
              People sign up with their name and email. Only{" "}
              {hostName ? `the people who run ${hostName} see` : "you see"} it.
            </Label>
          }
          checked={guestList}
          onChange={(on) => onChange({ guestList: on })}
        />
      </div>
      <div className={`${ROW} py-2.5`}>
        <textarea
          aria-label="About"
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description && id}
          placeholder="What should people know?"
          className="block min-h-[60px] w-full resize-none bg-transparent [field-sizing:content] placeholder:text-faint max-md:text-base"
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
