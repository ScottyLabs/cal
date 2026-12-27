import { useId, useState } from "react";
import type { Draft } from "../../utils/draft";
import { choose, describeRepeat, type Repeat } from "../../utils/recurrence";
import RepeatFields from "../RepeatFields";
import Switch from "../ui/Switch";
import { quietLink } from "../ui/links";

const ROW = "border-t border-line";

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
        label={
          <b className="py-2.5 font-semibold">
            {isOn && choice !== "weekly" ? "Repeats" : "Repeat weekly"}
          </b>
        }
        checked={isOn}
        onChange={(on) => {
          setIsChanging(false);
          onChange(choose(repeat, on ? "weekly" : "none", startDate));
        }}
      />
      {!isOn && first.choice !== "none" && (
        <p className="-mt-2 pb-2.5 text-13 text-muted">Later dates will be removed.</p>
      )}
      {isOn && (isChanging || error) && (
        <div className="pb-3">
          <RepeatFields repeat={repeat} startDate={startDate} error={error} onChange={onChange} />
        </div>
      )}
      {isOn && !isChanging && !error && (
        <p className="-mt-2 flex justify-between gap-3 pb-2.5 text-13 text-muted">
          {describeRepeat(repeat, startDate)}
          <button type="button" className={quietLink} onClick={() => setIsChanging(true)}>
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
  onChange: (change: Partial<Draft>) => void;
};

export default function DraftOptions({ draft, first, errors, onChange }: Props) {
  const id = useId();
  const { repeat, when, find, description } = draft;
  return (
    <div className="mt-4">
      {repeat ? (
        when.startDate &&
        !find && (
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
          To change how this event repeats, edit it in its original calendar.
        </p>
      )}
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
