import type { Draft } from "../../utils/draft";
import { choose, describeRepeat } from "../../utils/recurrence";
import RepeatFields from "../RepeatFields";
import Fact from "../ui/Fact";
import { quietLink } from "../ui/links";
import DraftLine, { type LineState } from "./DraftLine";

type Props = {
  draft: Draft;
  /** As it is saved. */
  first: Draft;
  error?: string;
  line: LineState;
  onChange: (change: Partial<Draft>) => void;
};

/** Whether it repeats. Every week is one click, and anything else is inside. */
export default function DraftRepeat({ draft, first, error, line, onChange }: Props) {
  const { repeat, when } = draft;
  if (!repeat) {
    return (
      <Fact icon="calendar">
        To change how this event repeats, edit it in its original calendar.
      </Fact>
    );
  }
  if (!when.startDate) return null;
  const isOn = repeat.choice !== "none";
  return (
    <DraftLine
      {...line}
      icon="calendar"
      label="Repeats"
      text={isOn ? describeRepeat(repeat, when.startDate) : "Does not repeat"}
      isSet={isOn}
      end={
        !isOn && (
          <button
            type="button"
            className={`${quietLink} flex-shrink-0`}
            onClick={() => onChange({ repeat: choose(repeat, "weekly", when.startDate) })}
          >
            Repeat weekly
          </button>
        )
      }
      notes={!isOn && first.repeat?.choice !== "none" && <p>Later dates will be removed.</p>}
    >
      <RepeatFields
        repeat={repeat}
        startDate={when.startDate}
        error={error}
        onChange={(next) => onChange({ repeat: next })}
      />
    </DraftLine>
  );
}
