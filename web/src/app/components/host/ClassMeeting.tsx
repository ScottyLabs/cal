import { useEffect, useRef, useState } from "react";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useChooseSection } from "../../hooks/useChooseSection";
import { useHostColor } from "../../hooks/useHostColor";
import { useWhenFree } from "../../hooks/useWhenFree";
import { useOpen } from "../../hooks/useOpen";
import { formatBlockHours, formatDay, formatStart } from "../../utils/calendarUtils";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey, fromKey, startOfWeek } from "../../utils/days";
import { openOf } from "../../utils/open";
import { hostStyle } from "../../utils/orgColors";
import { placeOf, placeText } from "../../utils/places";
import { isLecture as isLectureName } from "../../utils/sections";
import {
  endOf,
  isAlone,
  isExam,
  keyOf,
  otherTimes,
  overlapOf,
  sameThing,
  type Session,
  startOf,
  titleOf,
} from "../../utils/session";
import type { OpenCourse } from "../../utils/types";
import { DateMark } from "../calendar/DayNumber";
import SessionRow from "../calendar/SessionRow";
import { useSectionName } from "../calendar/useSectionName";
import { quietLink } from "../ui/links";
import Place from "../Place";
import PlaceMap, { isOnMap } from "../place/PlaceMap";
import Button from "../ui/Button";
import Fact from "../ui/Fact";
import Icon from "../ui/Icon";
import { Skeleton } from "../ui/States";
import Part from "../ui/Part";
import More from "../ui/More";

const SHOWN = 6;
const EXAM_SCHEDULE = "https://www.cmu.edu/hub/docs/final-exams.pdf";

/** "Recitation C, DH 1211, or L": going to one of them is going to the first. */
const choicesOf = ([first, ...others]: Session[], nameOf: (session: Session) => string) =>
  [nameOf(first!), placeText(first!.location), ...others.map(({ section }) => `or ${section}`)]
    .filter(Boolean)
    .join(", ");

const nearest = (sessions: Session[], to: Session) =>
  [...sessions].sort(
    (a, b) =>
      Math.abs(Date.parse(a.start) - Date.parse(to.start)) -
      Math.abs(Date.parse(b.start) - Date.parse(to.start)),
  )[0];

/** One class on one day, with a way to go to another section for that week. */
export default function ClassMeeting({
  course,
  event,
  day,
}: {
  course: OpenCourse;
  event: number;
  day: string;
}) {
  const { go } = useCalendar();
  const { choose, chosenIn } = useChooseSection(course);
  const color = useHostColor()(course.org_id);
  const week = startOfWeek(fromKey(day));
  const { sessions, loading } = useSessions(dayKey(week), dayKey(addDays(week, 7)));
  const [isAll, setIsAll] = useState(false);
  const sectionName = useSectionName();
  const { replace } = useOpen();
  const whenFree = useWhenFree();
  const answer = useRef<HTMLButtonElement>(null);
  const hasSwitched = useRef(false);
  const session = sessions.find((other) => other.event_id === event && other.day === day);

  // Their place in the list is gone once they go to what was there.
  useEffect(() => {
    if (!hasSwitched.current) return;
    hasSwitched.current = false;
    answer.current?.focus({ preventScroll: true });
    // With all that is above it.
    answer.current?.scrollIntoView?.({ block: "end" });
  }, [event, day]);

  if (loading) return <Skeleton className="mt-1 h-24" />;
  if (!session?.section) return null;

  const { section, going, every, semester = "", location, campus, is_evening: isEvening } = session;
  const now = campusNow();
  const isOver = endOf(session) <= now;
  const overlap = overlapOf(session, sessions);
  const same = sessions.filter(
    (other) => sameThing(session, other) && keyOf(other) !== keyOf(session) && endOf(other) > now,
  );
  const own = nearest(
    same.filter((other) => other.going),
    session,
  );
  // Their own section, which they left for this one.
  const left = nearest(
    same.filter((other) => other.every && !other.going),
    session,
  );
  const isFinal = isExam(session);
  const hasChosen =
    isAlone(session) ||
    chosenIn(semester).some((name) => isLectureName(name) === isLectureName(section));
  // Also on the way back to their own section, from one that is only for this week.
  const isSwap = !going && !!own && (!every || !own.every);
  const times = otherTimes(session, sessions);
  // The nearest that fit, in the order of the week.
  const shown = times
    .slice(0, isAll ? undefined : SHOWN)
    .sort((a, b) => a.sessions[0]!.start.localeCompare(b.sessions[0]!.start));
  /** Goes there in place of `from`, and shows it. */
  const switchTo = (to: Session, from?: Session) => {
    hasSwitched.current = to !== session;
    void go(...(from ? [{ session: from, going: false }] : []), { session: to, going: true });
    replace(openOf(to));
  };
  const place = placeOf(location, campus);
  let label = isSwap ? "Switch for this week" : "Go";
  if (isSwap && every) label = `Back to ${sectionName(session)}`;
  if (!hasChosen) label = "Choose this section";

  return (
    <>
      <div className="mb-4 grid gap-[11px]">
        <Fact icon="clock" title={sectionName(session)}>
          {formatDay(startOf(session))}, {formatBlockHours(startOf(session), endOf(session))}
        </Fact>
        <Fact icon="pin" title={<Place place={place} isDrawn={isOnMap(place)} />} />
        {!going && !isOver && (overlap || ["known", "loading"].includes(whenFree)) && (
          <Fact>
            {overlap && <span className="text-now">Overlaps {titleOf(overlap)}</span>}
            {!overlap && whenFree === "known" && "You're free"}
            {!overlap && whenFree === "loading" && <Skeleton className="my-0.5 h-3.5 w-20" />}
          </Fact>
        )}
      </div>
      {!isOver && going && (
        <Button
          ref={answer}
          variant="host"
          size="lg"
          className="w-full"
          style={hostStyle(color)}
          aria-pressed
          onClick={() =>
            void go(
              { session, going: false },
              ...(!every && left ? [{ session: left, going: true }] : []),
            )
          }
        >
          <Icon name="check" />
          Going
        </Button>
      )}
      {!isOver && !going && (
        <Button
          ref={answer}
          variant="primary"
          size="lg"
          className="w-full"
          onClick={() => {
            if (!hasChosen) return void choose(semester, section);
            switchTo(session, isSwap ? own : undefined);
          }}
        >
          {label}
        </Button>
      )}
      {!isOver && isEvening && (
        <>
          <Button
            variant="outline"
            size="lg"
            className="mt-2 w-full aria-pressed:bg-fill-strong aria-pressed:shadow-none"
            aria-pressed={every}
            onClick={() => void go({ session, going: !every, every: true })}
          >
            {every ? "Every week" : "Go every week"}
          </Button>
          <p className="mt-2 text-faint">Often only for exams. Check with your instructor.</p>
        </>
      )}
      {!isOver && going && !every && left && (
        <button
          type="button"
          className={`${quietLink} mt-2`}
          onClick={() => switchTo(left, session)}
        >
          Back to {sectionName(left)}
        </button>
      )}
      {!isOver && isSwap && (
        <p className="mt-2 text-faint">
          Instead of {sectionName(own)}, {formatDay(startOf(own))}, {formatStart(startOf(own))}
        </p>
      )}
      <PlaceMap session={session} sessions={sessions} isPage={false} />
      {isFinal && (
        <p className="mt-2 text-faint">
          Source:{" "}
          <a href={EXAM_SCHEDULE} target="_blank" rel="noopener noreferrer" className={quietLink}>
            Final exam schedule
          </a>
        </p>
      )}
      {hasChosen && times.length > 0 && (
        <Part title="Other sections this week">
          <ul className="space-y-[3px]">
            {shown.map(({ sessions: group, overlap: clash }, i) => (
              <SessionRow
                key={keyOf(group[0]!)}
                sessions={group}
                when={
                  <DateMark
                    date={startOf(group[0]!)}
                    above={shown[i - 1] && startOf(shown[i - 1]!.sessions[0]!)}
                  />
                }
                title={formatBlockHours(startOf(group[0]!), endOf(group[0]!))}
                overlap={clash}
                onGo={() => switchTo(group[0]!, going ? session : own)}
              >
                {choicesOf(group, sectionName)}
              </SessionRow>
            ))}
          </ul>
          {!isAll && <More count={times.length - SHOWN} onClick={() => setIsAll(true)} />}
        </Part>
      )}
    </>
  );
}
