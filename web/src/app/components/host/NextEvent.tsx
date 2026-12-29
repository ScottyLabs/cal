import type { ReactNode } from "react";
import { formatDay } from "../../utils/calendarUtils";
import { rhythmOf } from "../../utils/meetings";
import { whereText } from "../../utils/places";
import { type Session, startOf } from "../../utils/session";
import type { Series } from "../../utils/types";
import { DateChips } from "../event/Dates";
import EventPoster from "../event/EventPoster";
import { timesOf } from "../event/times";
import GoButton from "../GoButton";
import Fact from "../ui/Fact";

type Props = {
  series: Series;
  session: Session;
  /** The id of the club that they are all of. */
  of: number;
  /** "12 of 40 signed up", for the people who host it. */
  count?: string;
  /** Whether it fits, on a line that stays when that is on the button. */
  fit: ReactNode;
  hasGo: boolean;
  /** Whether they go is on its way. */
  isWaiting: boolean;
};

/** What a club holds next, where that is not much: its poster large, and beside it all that someone needs to come. */
export default function NextEvent(props: Props) {
  const { series, session, of, count, fit, hasGo, isWaiting } = props;
  const [day, hours] = timesOf(session);
  // How many more there are is seen below.
  const rhythm = rhythmOf({ ...series, more_dates: 0 });
  const dates = series.next_dates;
  return (
    <li className="host-next">
      <div>
        <div className="[grid-area:poster]">
          <EventPoster session={session} of={of} isAlone />
        </div>
        <div className="self-end [grid-area:when]">
          {session.picture && (
            <h3 className="mb-1 break-words text-17 font-semibold leading-[22px]">
              {session.title}
            </h3>
          )}
          <p className="host-next-day">
            <span className="host-next-long">{day}</span>
            <span className="host-next-short">{formatDay(startOf(session))}</span>
            <br />
            {hours}
          </p>
          {rhythm && (
            <p className="mt-1 text-muted">{rhythm.charAt(0).toUpperCase() + rhythm.slice(1)}</p>
          )}
        </div>
        <div className="mt-4 grid gap-2 [grid-area:facts]">
          <Fact icon="pin">{whereText(session) || "Location TBA"}</Fact>
          {count && <Fact icon="people" title={count} />}
          {fit && <Fact title={fit} />}
        </div>
        {(hasGo || isWaiting) && (
          <div className="mt-4 min-h-8 [grid-area:go] max-md:min-h-10">
            {hasGo && <GoButton session={session} name={session.title} />}
          </div>
        )}
        {dates.length > 0 && (
          <div className="mt-[22px] [grid-area:dates]">
            <h3 className="heading mb-[9px]">More dates</h3>
            <DateChips dates={dates} />
          </div>
        )}
      </div>
    </li>
  );
}
