import { type ReactNode, type Ref, useEffect, useRef } from "react";
import { Skeleton } from "@components/ui/States";
import { dayName } from "../utils/calendarUtils";
import { campusNow } from "../utils/clock";
import { fromKey, isThisWeek } from "../utils/days";
import { keyOf } from "../utils/session";
import type { Day, Listed } from "./days";
import WallPoster from "./WallPoster";
import { EventRow, HelpRow, ROWS } from "./Row";

const POSTERS =
  "mb-[18px] grid grid-cols-[repeat(auto-fill,minmax(min(100%,158px),1fr))] gap-x-3.5 gap-y-4 last:mb-0 max-md:grid-cols-2";

type SectionProps = {
  ref?: Ref<HTMLElement>;
  /** YYYY-MM-DD, by which the row of days finds it. */
  day?: string;
  heading: ReactNode;
  children: ReactNode;
};

function Section({ ref, day, heading, children }: SectionProps) {
  return (
    <section
      ref={ref}
      data-day={day}
      className="scroll-mt-[131px] max-md:scroll-mt-[143px] grid grid-cols-[104px_minmax(0,1fr)] border-t border-line px-[22px] pb-[26px] pt-[22px] first:border-0 max-lg:grid-cols-1 max-lg:gap-3 max-md:p-[18px]"
    >
      {heading}
      <div className="min-w-0">{children}</div>
    </section>
  );
}

const month = (date: Date) => date.toLocaleDateString("en-US", { month: "long" });

function DayHeading({ date, off }: { date: Date; off?: string }) {
  const name = dayName(date, campusNow());
  return (
    <h2
      aria-label={`${name}, ${month(date)} ${date.getDate()}`}
      className={`max-lg:flex max-lg:items-baseline max-lg:gap-2 ${name === "Today" ? "text-now" : ""}`}
    >
      <span className="num block text-40 leading-10 tracking-tight compressed max-md:text-28 max-md:leading-8">
        {date.getDate()}
      </span>
      <span className={`block max-md:text-15 ${name === "Today" ? "font-semibold" : "text-muted"}`}>
        {name}
      </span>
      {/* From a week on, the day of the week alone does not say which one. */}
      {!isThisWeek(date) && <span className="block text-faint max-md:text-15">{month(date)}</span>}
      {off && (
        <span className="mt-1.5 block pr-3 text-12 font-semibold leading-[15px] text-ink max-lg:mt-0 max-lg:text-13">
          {off}
        </span>
      )}
    </h2>
  );
}

/** What goes on for weeks, said once. */
export function GoingOn({ events }: { events: Listed[] }) {
  return (
    <Section heading={<h2 className="text-muted">Happening now</h2>}>
      <ul className={ROWS}>
        {events.map((event) => (
          <EventRow key={keyOf(event.session)} {...event} />
        ))}
      </ul>
    </Section>
  );
}

type Props = {
  day: Day;
  /** Why there are no classes on it: "University closed". */
  off?: string;
  /** Called when it is what the person looks at first. */
  onReach?: (day: string) => void;
};

/** Office hours of the person's courses in a row, then what is on as posters. */
export default function DaySection({ day: { key, help, posters, again }, off, onReach }: Props) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!onReach) return;
    // A line a little below the filters. The day that it goes through is the one at the top.
    const observer = new IntersectionObserver(
      (entries) => entries.at(-1)!.isIntersecting && onReach(key),
      { rootMargin: "-20% 0px -80%" },
    );
    observer.observe(section.current!);
    return () => observer.disconnect();
  }, [key, onReach]);
  return (
    <Section ref={section} day={key} heading={<DayHeading date={fromKey(key)} off={off} />}>
      {help.length > 0 && (
        <ul className={ROWS}>
          {help.map((row) => (
            <HelpRow key={keyOf(row.session)} {...row} />
          ))}
        </ul>
      )}
      {posters.length > 0 && (
        <ul className={POSTERS}>
          {posters.map((event) => (
            <WallPoster key={keyOf(event.session)} {...event} />
          ))}
        </ul>
      )}
      {again.length > 0 && (
        <ul className={ROWS}>
          {again.map((event) => (
            <EventRow key={keyOf(event.session)} {...event} />
          ))}
        </ul>
      )}
    </Section>
  );
}

export function LoadingDays() {
  return (
    <div aria-busy className="border-t border-line first:border-0">
      {[0, 1].map((day) => (
        <Section key={day} heading={<Skeleton className="h-10 w-10" />}>
          <div className={POSTERS}>
            {[0, 1, 2].map((poster) => (
              <div key={poster}>
                <Skeleton className="aspect-[4/5]" />
                <Skeleton className="mt-[9px] h-3 w-2/3" />
              </div>
            ))}
          </div>
        </Section>
      ))}
    </div>
  );
}
