import type { ReactNode } from "react";
import { Skeleton } from "@components/ui/States";
import { dayName, isThisWeek } from "../utils/dayName";
import { fromKey } from "../utils/days";
import { keyOf } from "../utils/session";
import type { Day, Listed } from "./days";
import EventPoster from "./EventPoster";
import { EventRow, HelpRow, ROWS } from "./Row";

const POSTERS =
  "mb-[18px] grid grid-cols-[repeat(auto-fill,minmax(min(100%,158px),1fr))] gap-x-3.5 gap-y-4 last:mb-0 max-md:grid-cols-2";

function Section({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[104px_minmax(0,1fr)] border-t border-line px-[22px] pb-[26px] pt-[22px] first:border-0 max-lg:grid-cols-1 max-lg:gap-3 max-md:p-[18px]">
      {heading}
      <div className="min-w-0">{children}</div>
    </section>
  );
}

const month = (date: Date) => date.toLocaleDateString("en-US", { month: "long" });
const weekday = (date: Date) => date.toLocaleDateString("en-US", { weekday: "long" });

function DayHeading({ date }: { date: Date }) {
  const isNear = isThisWeek(date);
  const name = isNear ? dayName(date) : weekday(date);
  return (
    <h2
      aria-label={`${name}, ${month(date)} ${date.getDate()}`}
      className={`max-lg:flex max-lg:items-baseline max-lg:gap-2 ${name === "Today" ? "text-now" : ""}`}
    >
      <span className="num block text-[44px] leading-10 tracking-[-0.02em] [font-stretch:72%] max-md:text-[32px] max-md:leading-8">
        {date.getDate()}
      </span>
      <span className={`block max-md:text-base ${name === "Today" ? "" : "text-muted"}`}>
        {name}
      </span>
      {/* From a week on, the day of the week alone does not say which one. */}
      {!isNear && <span className="block text-faint max-md:text-base">{month(date)}</span>}
    </h2>
  );
}

/** What goes on for weeks, said once. */
export function GoingOn({ events }: { events: Listed[] }) {
  return (
    <Section heading={<h2 className="text-muted">Going on now</h2>}>
      <ul className={ROWS}>
        {events.map((event) => (
          <EventRow key={keyOf(event.session)} {...event} />
        ))}
      </ul>
    </Section>
  );
}

/** Office hours of the person's courses in a row, then what is on as posters. */
export default function DaySection({ day: { key, help, posters, again } }: { day: Day }) {
  return (
    <Section heading={<DayHeading date={fromKey(key)} />}>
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
            <EventPoster key={keyOf(event.session)} {...event} />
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
    <div aria-busy>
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
