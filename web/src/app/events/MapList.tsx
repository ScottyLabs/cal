import { Fragment, type ReactNode } from "react";
import { useAuth } from "~/context/AuthContext";
import { usePointing } from "@components/calendar/DayList";
import DayRow, { timeOf } from "@components/calendar/DayRow";
import Button from "@components/ui/Button";
import Part from "@components/ui/Part";
import { useKnowsWhenFree } from "../hooks/useWhenFree";
import { fromKey } from "../utils/days";
import { hostStyle } from "../utils/orgColors";
import { keyOf } from "../utils/session";
import { eventsOf, type Filter, fits, type Listed } from "./days";
import { counted, type Placed } from "./onCampus";
import SignInLine from "./SignInLine";

type Props = {
  /** "Today", or the time that is chosen. */
  title: string;
  /** In order of time. */
  events: Placed[];
  isNow: (event: Placed) => boolean;
  inkOf: (building?: string) => string | undefined;
  /** What goes on all day or for weeks. */
  allDay: Listed[];
  /** YYYY-MM-DD */
  day: string;
  isToday: boolean;
  filter: Filter;
  /** What is searched for. */
  term: string;
  /** The only building that is shown. */
  only?: string;
  onAll: () => void;
  /** In place of the events: they are loading, or could not be. */
  children?: ReactNode;
};

/** The code of a building in its ink on the map, where other lists have a logo. */
const Code = ({ building, ink }: { building: string; ink?: string }) => (
  <span
    aria-hidden
    className={`num w-[38px] text-20 leading-5 ${ink ? "host-number" : ""}`}
    style={ink ? hostStyle(ink) : undefined}
  >
    {building}
  </span>
);

/** What the map shows: what is on now, then the rest in order of time. */
export default function MapList(props: Props) {
  const { title, events, isNow, inkOf, allDay, day, isToday, filter, term, only, onAll, children } =
    props;
  const { isSignedIn } = useAuth();
  const knowsWhenFree = useKnowsWhenFree();
  usePointing();
  const now = events.filter(isNow);
  const later = events.filter((event) => !isNow(event));
  const fitting = events.filter(fits).length;
  const isFar = events.some(({ session }) => session.is_far);
  // One that overlaps says so itself, and with that filter all of them fit.
  const saysFit =
    isSignedIn && knowsWhenFree && filter.whose !== "fits" && events.length > 1 && !isFar;
  const place = only ? ` in ${only}` : "";
  const count =
    events.length > 0
      ? `${counted(events.length)}${place}`
      : `No ${eventsOf(filter)}${place}${term && ` match "${term}"`}`;

  return (
    <section aria-label="On the map">
      {children ?? (
        <>
          <div className="mb-3.5 flex items-start gap-2">
            <div className="mr-auto min-w-0">
              <h2 className="title">{title}</h2>
              <p className="mt-[3px] break-words text-muted">
                {count}
                {saysFit &&
                  `, ${fitting || "none"} ${fitting === 1 ? "fits" : "fit"} your schedule`}
              </p>
              {!isSignedIn && <SignInLine className="mt-[3px]" />}
            </div>
            {only && (
              <Button variant="outline" size="sm" className="-my-1" onClick={onAll}>
                Show all
              </Button>
            )}
          </div>
          {[now, later].map(
            (part, i) =>
              part.length > 0 && (
                <Fragment key={i}>
                  {now.length > 0 && (
                    <h3
                      className={`mb-1 mt-3 flex items-center gap-2 text-12 font-semibold leading-[14px] after:h-[1.5px] after:flex-1 ${i === 0 ? "text-now after:bg-now" : "text-muted after:bg-line"}`}
                    >
                      {i === 0 ? "Now" : "Later"}
                    </h3>
                  )}
                  <ul className="space-y-[3px]">
                    {part.map((event) => (
                      <DayRow
                        key={keyOf(event.session)}
                        sessions={[event.session]}
                        time={timeOf(event.session, fromKey(day))}
                        mark={
                          event.building && (
                            <Code building={event.building} ink={inkOf(event.building)} />
                          )
                        }
                        overlap={event.overlap}
                      />
                    ))}
                  </ul>
                </Fragment>
              ),
          )}
        </>
      )}
      {allDay.length > 0 && !only && (
        <Part title={isToday ? "Happening now" : "All day"}>
          <ul className="space-y-[3px]">
            {allDay.map(({ session, overlap }) => (
              <DayRow key={keyOf(session)} sessions={[session]} time="" overlap={overlap} />
            ))}
          </ul>
        </Part>
      )}
    </section>
  );
}
