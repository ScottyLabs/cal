import { useState } from "react";
import type { EventType } from "../../types/EventType";
import {
  changesOf,
  type Dates,
  describeChange,
  describeLater,
  onlyOn,
  people,
} from "../../utils/dates";
import type { Draft } from "../../utils/draft";
import Modal from "../Modal";
import Button from "../ui/Button";
import HostMessage from "./HostMessage";

type ChoiceProps = { title: string; disabled?: boolean; onChoose: () => void; children: string };

function Choice({ title, disabled, onChoose, children }: ChoiceProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      className="block w-full rounded-control px-4 py-3 text-left shadow-outline hover:bg-fill disabled:cursor-not-allowed disabled:hover:bg-transparent"
      onClick={onChoose}
    >
      <b className={`block font-semibold ${disabled ? "text-faint" : ""}`}>{title}</b>
      <span className="block break-words text-muted">{children}</span>
    </button>
  );
}

const reach = (count: number) => `${people(count)} will be notified`;

type Props = {
  draft: Draft;
  first: Draft;
  event: EventType;
  onSave: (message: string, dates?: Dates) => void;
  onClose: () => void;
};

/** Whether this has to be asked: which dates a change is for, or what to say to those who go. */
export function hasToAsk(draft: Draft, first: Draft, event: EventType) {
  const { isOfDates, isNews } = changesOf(draft, first);
  return event.day ? isOfDates : isNews && !!event.tells?.later;
}

/** Which dates a change is for, and what the host says about it. */
export default function SaveDates({ draft, first, event, onSave, onClose }: Props) {
  const [message, setMessage] = useState("");
  const { fitsOneDate, isNews } = changesOf(draft, first);
  const { day, tells = { date: 0, later: 0 } } = event;
  const isAsked = isNews && tells.later > 0;
  // When it is the same for both, it is said once.
  const differs = isAsked && !!day && tells.date !== tells.later;
  const withReach = (change: string, count: number) =>
    differs && count > 0 ? `${change}. ${reach(count)}.` : change;
  const say = isAsked && (
    <HostMessage
      label={differs ? "Add a message:" : `${reach(tells.later)}. Add a message:`}
      value={message}
      onChange={setMessage}
    />
  );

  if (!day) {
    return (
      <Modal
        show
        title="Save changes?"
        onClose={onClose}
        footer={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={() => onSave(message)}>
              Save
            </Button>
          </>
        }
      >
        <p className="mb-4 break-words">{describeChange(draft, first)}</p>
        {say}
      </Modal>
    );
  }
  return (
    <Modal
      show
      title="Save changes to"
      onClose={onClose}
      footer={<Button onClick={onClose}>Cancel</Button>}
    >
      <div className="grid gap-2">
        <Choice
          title={onlyOn(day)}
          disabled={!fitsOneDate}
          onChoose={() => onSave(message, { from: day, only: true })}
        >
          {fitsOneDate
            ? withReach(describeChange(draft, first), tells.date)
            : "You can't change sign-ups, the poster or how it repeats for just one date"}
        </Choice>
        <Choice
          title="This and all later dates"
          onChoose={() => onSave(message, { from: day, only: false })}
        >
          {withReach(describeLater(draft, first), tells.later)}
        </Choice>
      </div>
      {say && <div className="mt-4">{say}</div>}
    </Modal>
  );
}
