import type { ReactNode } from "react";
import { useAuth } from "~/context/AuthContext";
import { usePointing } from "@components/calendar/DayList";
import { fullName } from "@components/calendar/names";
import DateRow from "@components/host/DateRow";
import Button from "@components/ui/Button";
import { BUILDINGS } from "../utils/buildings";
import { formatStart } from "../utils/calendarUtils";
import { hostStyle } from "../utils/orgColors";
import { whereText } from "../utils/places";
import { endOf, keyOf, startOf, titleOf } from "../utils/session";
import type { Filter, Listed } from "./days";
import { counted, type Group, type Placed } from "./onCampus";
import { EventRow } from "./Row";

/** "Wiegand Gym, until 9 PM" */
function aboutOf({ session, building }: Placed) {
  const place = whereText(session);
  const [start, end] = [startOf(session), endOf(session)];
  // Some do not say when they end.
  const time = end > start ? `until ${formatStart(end)}` : `at ${formatStart(start)}`;
  const about = place && place !== building ? `${place}, ${time}` : time;
  return about.charAt(0).toUpperCase() + about.slice(1);
}

const Rows = ({ events }: { events: Placed[] }) => (
  <ul className="col-start-2 min-w-0">
    {events.map((event) => (
      <DateRow
        key={keyOf(event.session)}
        session={event.session}
        title={event.session.kind === "help" ? fullName([event.session]) : titleOf(event.session)}
        overlap={event.overlap}
      >
        {aboutOf(event)}
      </DateRow>
    ))}
  </ul>
);

const GROUP = "grid grid-cols-[46px_minmax(0,1fr)] border-t border-line py-[5px]";

type Props = {
  /** "7:10 PM" */
  time: string;
  groups: Group[];
  inks: ReadonlyMap<string, string>;
  /** What goes on all day or for weeks. */
  allDay: Listed[];
  isToday: boolean;
  filter: Filter;
  /** The only building that is shown. */
  only?: string;
  onAll: () => void;
  /** In place of the events: they are loading, or there are none. */
  children?: ReactNode;
};

/** What is on at the time of the map, by building. */
export default function PlaceList(props: Props) {
  const { time, groups, inks, allDay, isToday, filter, only, onAll, children } = props;
  const { isSignedIn } = useAuth();
  usePointing();
  const events = groups.flatMap((group) => group.events);
  const fitting = events.filter(({ overlap }) => !overlap).length;
  // One that overlaps says so itself, and with that filter all of them fit.
  const saysFit = isSignedIn && filter !== "fits" && events.length > 1;
  const count = [
    `${counted(events.length)}${only ? ` in ${only}` : ""}`,
    saysFit && `${fitting || "none"} ${fitting === 1 ? "fits" : "fit"} your schedule`,
  ];

  return (
    <section aria-label="On the map">
      <div className="flex items-start gap-2">
        <h2 className="title mr-auto min-w-0">Happening at {time}</h2>
        {only && (
          <Button variant="outline" size="sm" className="-my-1" onClick={onAll}>
            Show all
          </Button>
        )}
      </div>
      {children ?? (
        <>
          <p className="mb-4 mt-0.5 text-muted">{count.filter(Boolean).join(", ")}</p>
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
        <div className="mt-6">
          <h3 className="pb-1.5 text-muted">{isToday ? "Happening now" : "All day"}</h3>
          <ul className="border-t border-line">
            {allDay.map((event) => (
              <EventRow key={keyOf(event.session)} {...event} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
