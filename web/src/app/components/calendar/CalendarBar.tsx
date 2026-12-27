import Link from "next/link";
import { useOpen } from "../../hooks/useOpen";
import { PhoneAccount } from "../frame/Account";
import GlobalSearch from "../search/GlobalSearch";
import Icon from "../ui/Icon";

export type View = "day" | "week" | "month";
const NAMES = { day: "Day", week: "Week", month: "Month" };

export const CONTROL =
  "flex h-8 flex-shrink-0 items-center justify-center rounded-control px-[11px] font-medium transition-colors hover:bg-fill";
const SQUARE = `${CONTROL} w-8 !px-0 max-md:h-10 max-md:w-10`;

type Props = {
  /** "January", and "2027" beside it in gray. */
  title: [string, string];
  view: View;
  /** Those there is room for. */
  views: View[];
  isToday: boolean;
  onView: (view: View) => void;
  onStep: (direction: 1 | -1) => void;
  onToday: () => void;
};

function Title({ title: [name, rest] }: Pick<Props, "title">) {
  return (
    <>
      {name}{" "}
      <span className="if-roomy font-normal text-faint max-md:text-20 md:ml-[3px]">{rest}</span>
    </>
  );
}

export function Arrows({ view, onStep }: Pick<Props, "view" | "onStep">) {
  return (
    <>
      <button
        type="button"
        aria-label={`Previous ${view}`}
        className={SQUARE}
        onClick={() => onStep(-1)}
      >
        <Icon name="left" className="max-md:h-[19px] max-md:w-[19px]" />
      </button>
      <button
        type="button"
        aria-label={`Next ${view}`}
        className={SQUARE}
        onClick={() => onStep(1)}
      >
        <Icon name="right" className="max-md:h-[19px] max-md:w-[19px]" />
      </button>
    </>
  );
}

/** What the calendar shows, and the ways to another time. */
export default function CalendarBar(props: Props) {
  const { title, view, views, isToday, onView, onStep, onToday } = props;
  const { show } = useOpen();
  return (
    <div className="calendar-bar">
      <h1 aria-live="polite" className="title mr-auto truncate">
        <Title title={title} />
      </h1>
      {view === "week" && (
        <Link href="/focus" className={`${CONTROL} if-roomy`}>
          Focus
        </Link>
      )}
      <span className="relative flex-shrink-0">
        <select
          aria-label="View"
          value={view}
          className={`${CONTROL} cursor-pointer appearance-none bg-transparent !pr-[27px] [field-sizing:content]`}
          onChange={(e) => onView(e.target.value as View)}
        >
          {views.map((option) => (
            <option key={option} value={option}>
              {NAMES[option]}
            </option>
          ))}
        </select>
        <Icon
          name="right"
          size={13}
          className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rotate-90 text-faint"
        />
      </span>
      <button type="button" className={`${CONTROL} ${isToday ? "if-roomy" : ""}`} onClick={onToday}>
        Today
      </button>
      <Arrows view={view} onStep={onStep} />
      <button
        type="button"
        aria-label="Host an event"
        className="ml-2 h-8 flex-shrink-0 rounded-control bg-ink px-[13px] font-semibold text-surface transition-opacity hover:opacity-85"
        onClick={() => show({ kind: "draft" })}
      >
        <span className="if-roomy">Host an event</span>
        <Icon name="plus" className="if-tight" />
      </button>
    </div>
  );
}

/** The same on a phone, where the title is the way to the month and back. */
export function PhoneBar({ title, view, isToday, onView, onStep, onToday }: Props) {
  const { show } = useOpen();
  return (
    <div className="flex h-14 flex-shrink-0 items-center gap-1 pl-[18px] pr-2">
      <h1 aria-live="polite" className="mr-auto min-w-0">
        <button
          type="button"
          aria-label={`${title.join(" ")}, show ${view === "month" ? "the day" : "the month"}`}
          className="title block max-w-full truncate !leading-[44px]"
          onClick={() => onView(view === "month" ? "day" : "month")}
        >
          <Title title={title} />
        </button>
      </h1>
      {!isToday && (
        <button type="button" className={`${CONTROL} max-md:h-10`} onClick={onToday}>
          Today
        </button>
      )}
      {view === "month" && <Arrows view={view} onStep={onStep} />}
      <GlobalSearch />
      <button
        type="button"
        aria-label="Host an event"
        className={SQUARE}
        onClick={() => show({ kind: "draft" })}
      >
        <Icon name="plus" size={19} />
      </button>
      <PhoneAccount />
    </div>
  );
}
