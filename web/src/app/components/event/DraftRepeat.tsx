import { useCalendar } from "~/context/CalendarContext";
import { daysOffIn } from "../../utils/academicDates";
import { type Draft, repeatProblem } from "../../utils/draft";
import { choose, datesOf, describeRepeat } from "../../utils/recurrence";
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
  const { academicDates } = useCalendar();
  if (!repeat) {
    return (
      <Fact icon="calendar">
        To change how this event repeats, edit it in its original calendar.
      </Fact>
    );
  }
  if (!when.startDate) return null;
  const isOn = repeat.choice !== "none";
  const off = daysOffIn(datesOf(repeat, when.startDate), academicDates);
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
      notes={
        <>
          {!isOn && first.repeat?.choice !== "none" && <p>Later dates will be removed.</p>}
          {off && (
            <p className="flex items-start gap-3">
              <span className="min-w-0 flex-1">
                {repeat.skipsDaysOff ? "Skips" : "Includes"} {off}
              </span>
              <button
                type="button"
                className={`${quietLink} flex-shrink-0`}
                onClick={() =>
                  onChange({ repeat: { ...repeat, skipsDaysOff: !repeat.skipsDaysOff } })
                }
              >
                {repeat.skipsDaysOff ? "Include" : "Skip"}
              </button>
            </p>
          )}
        </>
      }
    >
      <RepeatFields
        repeat={repeat}
        startDate={when.startDate}
        problem={error ? repeatProblem(repeat, when.startDate) : undefined}
        onChange={(next) => onChange({ repeat: next })}
      />
    </DraftLine>
  );
}
