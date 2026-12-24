import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import Button from "../ui/Button";

const VIEWS = ["day", "week", "month"] as const;
export type View = (typeof VIEWS)[number];

type Props = {
  /** "January", and "2027" beside it in gray. */
  title: [string, string];
  view: View;
  /** Which of them there is room for. A phone has a day and a month. */
  views: View[];
  isPhone: boolean;
  onView: (view: View) => void;
  onStep: (direction: 1 | -1) => void;
  onToday: () => void;
};

/** What the calendar shows, and the ways to another time. */
export default function CalendarBar({
  title: [name, rest],
  view,
  views,
  isPhone,
  onView,
  onStep,
  onToday,
}: Props) {
  const arrow = (direction: 1 | -1) => (
    <Button
      variant="quiet"
      size="icon"
      className="max-md:h-11 max-md:w-11"
      aria-label={`${direction < 0 ? "Previous" : "Next"} ${view}`}
      onClick={() => onStep(direction)}
    >
      {direction < 0 ? (
        <FiChevronLeft aria-hidden size={17} />
      ) : (
        <FiChevronRight aria-hidden size={17} />
      )}
    </Button>
  );

  return (
    <div className="flex h-[60px] flex-shrink-0 items-center gap-1 pl-[22px] pr-4 max-md:h-14 max-md:pl-[18px] max-md:pr-2">
      <h1 aria-live="polite" className="title mr-auto truncate">
        {name} <span className="font-normal text-faint max-md:text-lg">{rest}</span>
      </h1>
      <Button variant="quiet" size="sm" className="max-md:h-11" onClick={onToday}>
        Today
      </Button>
      {(!isPhone || view === "month") && (
        <>
          {arrow(-1)}
          {arrow(1)}
        </>
      )}
      {isPhone ? (
        <Button
          variant="quiet"
          size="sm"
          className="max-md:h-11 aria-pressed:bg-fill-strong aria-pressed:text-ink"
          aria-pressed={view === "month"}
          onClick={() => onView(view === "month" ? "day" : "month")}
        >
          Month
        </Button>
      ) : (
        <div role="group" aria-label="View" className="ml-2 flex rounded-[7px] bg-fill p-0.5">
          {VIEWS.filter((option) => views.includes(option)).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === view}
              className="h-7 rounded-[5px] px-2.5 font-medium capitalize text-muted hover:text-ink aria-pressed:bg-surface aria-pressed:font-semibold aria-pressed:text-ink dark:aria-pressed:bg-fill-strong"
              onClick={() => onView(option)}
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
