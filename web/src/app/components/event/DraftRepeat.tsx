import { useCalendar } from "~/context/CalendarContext";
import { daysOffIn } from "../../utils/academicDates";
import { type Draft, repeatProblem } from "../../utils/draft";
import { seriesFrom } from "../../utils/plan";
import { choose, datesOf, describeRepeat } from "../../utils/recurrence";
import RepeatFields, { DaysOff } from "../RepeatFields";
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
  const { repeat, when, find } = draft;
  const { academicDates } = useCalendar();
  if (!repeat) {
    return (
      <Fact icon="calendar">
        To change how this event repeats, edit it in its original calendar.
      </Fact>
    );
  }
  const last = find?.last_day;
  const startDate = when.startDate || last;
  if (!startDate) return null;
  const isOn = repeat.choice !== "none";
  const series = find ? seriesFrom(repeat, find) : [datesOf(repeat, startDate)];
  return (
    <DraftLine
      {...line}
      icon="calendar"
      label="Repeats"
      text={isOn ? describeRepeat(repeat, last ?? startDate, !!find) : "Does not repeat"}
      isSet={isOn}
      end={
        !isOn && (
          <button
            type="button"
            className={`${quietLink} flex-shrink-0`}
            onClick={() => onChange({ repeat: choose(repeat, "weekly", startDate) })}
          >
            Repeat weekly
          </button>
        )
      }
      notes={
        <>
          {!isOn && first.repeat?.choice !== "none" && <p>Later dates will be removed.</p>}
          <DaysOff
            off={daysOffIn(series, academicDates)}
            repeat={repeat}
            onChange={(next) => onChange({ repeat: next })}
          />
        </>
      }
    >
      <RepeatFields
        repeat={repeat}
        startDate={startDate}
        last={last}
        problem={error ? repeatProblem(repeat, last ?? startDate, !!find) : undefined}
        onChange={(next) => onChange({ repeat: next })}
      />
    </DraftLine>
  );
}
