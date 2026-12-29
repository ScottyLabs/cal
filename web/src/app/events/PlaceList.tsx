import type { ReactNode } from "react";
import { useAuth } from "~/context/AuthContext";
import { usePointing } from "@components/calendar/DayList";
import { fullName } from "@components/calendar/names";
import DayRow from "@components/calendar/DayRow";
import SessionRow from "@components/calendar/SessionRow";
import Button from "@components/ui/Button";
import Part from "@components/ui/Part";
import { useKnowsWhenFree } from "../hooks/useWhenFree";
import { BUILDINGS } from "../utils/buildings";
import { formatStart, unbroken } from "../utils/calendarUtils";
import { hostStyle } from "../utils/orgColors";
import { whereText } from "../utils/places";
import { endOf, hostNames, keyOf, startOf, titleOf } from "../utils/session";
import { eventsOf, type Filter, fits, type Listed } from "./days";
import { counted, type Group, type Placed } from "./onCampus";
import SignInLine from "./SignInLine";

/** "Wiegand Gym, until 9 PM" */
function aboutOf({ session, building }: Placed) {
  const place = whereText(session);
  const [start, end] = [startOf(session), endOf(session)];
  // Some do not say when they end.
  const time = end > start ? `until ${formatStart(end)}` : `at ${formatStart(start)}`;
  const about = place && place !== building ? `${place}, ${time}` : time;
  return unbroken(about.charAt(0).toUpperCase() + about.slice(1));
}

const Rows = ({ events }: { events: Placed[] }) => (
  <ul className="col-start-2 min-w-0 space-y-[3px]">
    {events.map((event) => (
      <SessionRow
        key={keyOf(event.session)}
        sessions={[event.session]}
        title={event.session.kind === "help" ? fullName([event.session]) : titleOf(event.session)}
        overlap={event.overlap}
      >
        {/* That of a course has its number already. */}
        {event.session.kind === "event" && (
          <span className="block">{hostNames(event.session)}</span>
        )}
        {aboutOf(event)}
      </SessionRow>
    ))}
  </ul>
);

const GROUP = "grid grid-cols-[50px_minmax(0,1fr)] border-t border-line py-[5px]";

type Props = {
  groups: Group[];
  inks: ReadonlyMap<string, string>;
  /** What goes on all day or for weeks. */
  allDay: Listed[];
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

/** What is on at the time of the map, by building. */
export default function PlaceList(props: Props) {
  const { groups, inks, allDay, isToday, filter, term, only, onAll, children } = props;
  const { isSignedIn } = useAuth();
  const knowsWhenFree = useKnowsWhenFree();
  usePointing();
  const events = groups.flatMap((group) => group.events);
  const fitting = events.filter(fits).length;
  const isFar = events.some(({ session }) => session.is_far);
  // One that overlaps says so itself, and with that filter all of them fit.
  const saysFit =
    isSignedIn && knowsWhenFree && filter.whose !== "fits" && events.length > 1 && !isFar;
  const place = only ? ` in ${only}` : "";
  const none = `No ${eventsOf(filter)}${place}${term && ` match "${term}"`}`;

  return (
    <section aria-label="On the map">
      {children ?? (
        <>
          <div className="mb-3.5 flex items-start gap-2">
            <div className="mr-auto min-w-0">
              <h2 className="title break-words">
                {events.length > 0 ? `${counted(events.length)}${place}` : none}
              </h2>
              {!isSignedIn && <SignInLine className="mt-[3px]" />}
              {saysFit && (
                <p className="mt-[3px] text-muted">
                  {`${fitting || "None"} ${fitting === 1 ? "fits" : "fit"} your schedule`}
                </p>
              )}
            </div>
            {only && (
              <Button variant="outline" size="sm" className="-my-1" onClick={onAll}>
                Show all
              </Button>
            )}
          </div>
          <ul>
            {groups.map(({ building, apart, events: own }) => {
              const ink = building && inks.get(building);
              return (
                <li key={building ?? apart} className={GROUP}>
                  {building ? (
                    <h3
                      aria-label={BUILDINGS[building]!.names[0]}
                      className={`num pt-1.5 text-20 leading-5 ${ink ? "host-number" : ""}`}
                      style={ink ? hostStyle(ink) : undefined}
                    >
                      {building}
                    </h3>
                  ) : (
                    <h3 className="col-span-2 pb-0.5 pt-1.5 text-muted">{apart}</h3>
                  )}
                  <Rows events={own} />
                </li>
              );
            })}
          </ul>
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
