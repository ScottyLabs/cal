import { FiCheck } from "react-icons/fi";
import { GoButton } from "@components/EventRow";
import Place from "@components/Place";
import Button from "@components/ui/Button";
import { useCalendar } from "~/context/CalendarContext";
import { useOpen } from "../../hooks/useOpen";
import { openOf } from "../../utils/open";
import { nextDate, usualTimes } from "../../utils/meetings";
import { keyOf, nameOf, type Session } from "../../utils/session";
import type { Series } from "../../utils/types";

type Props = {
  series: Series;
  /** Its next date, which the calendar leaves out for tutoring of a course the person does not follow. */
  session?: Session;
  /** What the person goes to at that time. */
  overlap?: Session;
};

/** Something that happens again and again: how often, to go to every time, and its next date, to go once. */
export default function SeriesRow({ series, session, overlap }: Props) {
  const { show } = useOpen();
  const { point, pointed, selected } = useCalendar();
  const { title, location, more_dates } = series;
  const usual = usualTimes(series);
  const key = session && keyOf(session);
  const isOpen = key && (pointed.includes(key) || (selected && keyOf(selected) === key));

  return (
    <li
      className={`-mx-2 rounded-lg px-2 py-2 text-[13px] leading-5 text-muted ${isOpen ? "bg-fill" : ""}`}
      onMouseEnter={() => session && point(session)}
      onMouseLeave={() => point()}
    >
      <h3 className="break-words text-sm font-medium text-ink">
        {session ? (
          <button
            type="button"
            data-keys={key}
            className="rounded-md text-left underline-offset-2 hover:underline"
            onClick={() => show(openOf(session))}
            onFocus={() => point(session)}
            onBlur={() => point()}
          >
            {title}
          </button>
        ) : (
          title
        )}
      </h3>
      {more_dates > 0 && (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            {usual.length > 0
              ? usual.map((times) => <p key={times}>{times}</p>)
              : `${more_dates + 1} dates`}
          </div>
          {session?.repeats && <EveryButton session={session} />}
        </div>
      )}
      <div className="mt-1 flex items-start gap-3">
        <div className="min-w-0 flex-1 break-words py-1.5 max-md:py-3">
          <p>{nextDate(series)}</p>
          <p>
            <Place location={location} compact />
          </p>
          {overlap && <p className="text-ink">Overlaps {nameOf(overlap)}</p>}
        </div>
        {session && <GoButton session={session} name={title} />}
      </div>
    </li>
  );
}

function EveryButton({ session }: { session: Session }) {
  const { go } = useCalendar();
  const { every, repeats, title } = session;
  const label = repeats === "weekly" ? "Every week" : "Every time";
  return (
    <Button
      variant={every ? "quiet" : "neutral"}
      size="sm"
      className="max-md:h-11"
      aria-pressed={every}
      aria-label={`${label}, ${title}`}
      onClick={() => void go({ session, going: !every, every: true })}
    >
      {every && <FiCheck aria-hidden size={14} />}
      {label}
    </Button>
  );
}
