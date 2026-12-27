import { useState } from "react";
import type { EventType } from "../../types/EventType";
import { changesOf, type Dates, describeChange, describeLater, people } from "../../utils/dates";
import type { Draft } from "../../utils/draft";
import Modal from "../Modal";
import Button from "../ui/Button";
import HostMessage from "./HostMessage";
import WhichDates from "./WhichDates";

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
  const { fitsOneDate, isNews } = changesOf(draft, first);
  const { day, tells = { date: 0, later: 0 } } = event;
  const [only, setOnly] = useState(!!day && fitsOneDate);
  const [message, setMessage] = useState("");
  const count = only ? tells.date : tells.later;
  const isTold = isNews && count > 0;

  return (
    <Modal
      show
      title="Save changes?"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => onSave(isTold ? message : "", day ? { from: day, only } : undefined)}
          >
            Save
          </Button>
        </>
      }
    >
      {day ? (
        <WhichDates
          day={day}
          only={only}
          onChange={setOnly}
          notOnly={
            fitsOneDate
              ? undefined
              : "You can't change sign-ups, the poster or how it repeats for just one date"
          }
          about={{ only: describeChange(draft, first), later: describeLater(draft, first) }}
        />
      ) : (
        <p className="break-words">{describeChange(draft, first)}</p>
      )}
      {isTold && (
        <div className="mt-4">
          <HostMessage
            label={`${people(count)} will be notified. Add a message:`}
            value={message}
            onChange={setMessage}
          />
        </div>
      )}
    </Modal>
  );
}
