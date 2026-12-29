import Link from "next/link";
import { PhoneAccount } from "../frame/Account";
import HostEventButton from "../HostEventButton";
import GlobalSearch from "../search/GlobalSearch";
import Button, { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import { quietLink } from "../ui/links";

export type View = "day" | "week" | "month";
const NAMES = { day: "Day", week: "Week", month: "Month" };

const CONTROL = buttonClass({ variant: "quiet", size: "sm" });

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
  /** Opens the day with what changed, when something did and no day is there. */
  onUpdates?: () => void;
  /** The semester, when it is not that of today. Beside a sidebar it is there. */
  semester?: string;
};

function Title({ title: [name, rest] }: Pick<Props, "title">) {
  return (
    <>
      {name}{" "}
      <span className="if-roomy font-normal text-faint max-md:text-20 max-md:condensed max-[359px]:hidden md:ml-[3px]">
        {rest}
      </span>
    </>
  );
}

export function Arrows({ view, onStep }: Pick<Props, "view" | "onStep">) {
  const arrow = "max-md:h-[19px] max-md:w-[19px]";
  return (
    <>
      <Button
        variant="quiet"
        size="icon"
        aria-label={`Previous ${view}`}
        onClick={() => onStep(-1)}
      >
        <Icon name="left" className={arrow} />
      </Button>
      <Button variant="quiet" size="icon" aria-label={`Next ${view}`} onClick={() => onStep(1)}>
        <Icon name="right" className={arrow} />
      </Button>
    </>
  );
}

/** What the calendar shows, and the ways to another time. */
export default function CalendarBar(props: Props) {
  const { title, view, views, isToday, onView, onStep, onToday, onUpdates } = props;
  return (
    <div className="calendar-bar">
      <h1 aria-live="polite" className="title mr-auto truncate">
        <Title title={title} />
      </h1>
      {/* The first, so that nothing beside it moves when it comes. */}
      {onUpdates && (
        <Button variant="quiet" size="sm" onClick={onUpdates}>
          Updates
        </Button>
      )}
      <Link href="/focus" className={CONTROL}>
        Focus
      </Link>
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
      <Button variant="quiet" size="sm" className={isToday ? "if-roomy" : ""} onClick={onToday}>
        Today
      </Button>
      <Arrows view={view} onStep={onStep} />
      <HostEventButton />
    </div>
  );
}

/** The same on a phone, where the title is the way to the month and back. A date that has no room beside its day is not there. */
export function PhoneBar(props: Props) {
  const { title, view, isToday, onView, onStep, onToday, onUpdates, semester } = props;
  // Beside the arrows there is no room for more.
  const short: Props["title"] = [title[0].slice(0, 3), isToday ? title[1] : ""];
  return (
    <>
      <div className="flex h-14 flex-shrink-0 items-center gap-1 pl-[18px] pr-2 max-[359px]:gap-0 max-[359px]:pl-3.5 max-[359px]:pr-1">
        <h1 aria-live="polite" className="mr-auto min-w-0">
          <button
            type="button"
            aria-label={`${title.join(" ")}, show ${view === "month" ? "the day" : "the month"}`}
            className="title flex h-11 max-w-full flex-wrap gap-x-1.5 overflow-hidden !leading-[44px] max-[359px]:text-20"
            onClick={() => onView(view === "month" ? "day" : "month")}
          >
            <Title title={view === "month" ? short : title} />
          </button>
        </h1>
        {!isToday && (
          <Button variant="quiet" size="sm" onClick={onToday}>
            Today
          </Button>
        )}
        {isToday && view === "day" && (
          <Link href="/focus" className={CONTROL}>
            Focus
          </Link>
        )}
        {view === "month" && <Arrows view={view} onStep={onStep} />}
        <GlobalSearch />
        <HostEventButton />
        <PhoneAccount />
      </div>
      {semester && <p className="mb-3 ml-[18px] text-14 leading-5 text-muted">{semester}</p>}
      {onUpdates && (
        <button
          type="button"
          className={`${quietLink} mb-3 ml-[18px] self-start`}
          onClick={onUpdates}
        >
          Updates
        </button>
      )}
    </>
  );
}
