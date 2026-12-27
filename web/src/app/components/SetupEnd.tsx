"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "~/context/AuthContext";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useIsMobile } from "../hooks/useIsMobile";
import { useResource } from "../hooks/useResource";
import { fetchSuggested, type Suggested } from "../utils/api/calendar";
import { formatBlockHours, formatDay } from "../utils/calendarUtils";
import { addDays, dayKey, daysFrom, fromKey, startOfWeek } from "../utils/days";
import { openOf } from "../utils/open";
import { placeText } from "../utils/places";
import { endOf, keyOf, overlapOf, startOf } from "../utils/session";
import { setSetupStep, useIsFilling } from "../utils/setup";
import type { Club, Course } from "../utils/types";
import { EmailSwitches, useMyEmails } from "./EmailSettings";
import { weekday } from "./calendar/DayNumber";
import DayShape from "./calendar/DayShape";
import { useWeek } from "./calendar/useWeek";
import Poster from "./event/Poster";
import PosterMark from "./event/PosterMark";
import { posterOf } from "./event/times";
import GoButton from "./GoButton";
import OpenLink from "./OpenLink";
import SetupSheet, { FOOTER } from "./SetupSheet";
import Button from "./ui/Button";

const SHOWN = 3;
const load = () => fetchSuggested();

const count = (number: number, one: string, more: string) =>
  `${number} ${number === 1 ? one : more}`;

const withClasses = (courses: Course[]) =>
  courses.filter(({ terms }) => terms.some(({ chosen }) => chosen.length > 0));

/** What they have now. */
function haveText(courses: Course[], clubs: Club[]) {
  const classes = withClasses(courses);
  const follow = `ou follow ${count(clubs.length, "club", "clubs")}.`;
  if (classes.length > 0) {
    const have = `${count(classes.length, "class is", "classes are")} on your calendar`;
    return clubs.length > 0 ? `${have}, and y${follow}` : `${have}.`;
  }
  if (clubs.length > 0) return `Y${follow}`;
  return "You can add courses and clubs at any time.";
}

/** A name that is written like one, and leaves room for the rest. */
const greet = (name = "") =>
  /^\p{Lu}[\p{L}'-]{1,11}$/u.test(name) && name !== name.toUpperCase() ? `, ${name}` : "";

/** On a phone, which has no calendar beside this: the same week, small. */
function SmallWeek() {
  const { day } = useCalendar();
  const { sessions } = useWeek(day);
  const isFilling = useIsFilling();
  if (!day || !sessions.some(({ going }) => going)) return null;
  return (
    <div
      aria-hidden
      className={`mt-5 grid grid-cols-7 gap-1 text-center text-12 text-faint ${isFilling ? "fills-in" : ""}`}
    >
      {daysFrom(startOfWeek(fromKey(day)), 7).map((date) => (
        <span key={dayKey(date)}>
          {weekday(date)[0]}
          <DayShape day={date} sessions={sessions} className="mt-1 h-24 w-full bg-fill" />
        </span>
      ))}
    </div>
  );
}

function Event({ session }: { session: Suggested }) {
  const [start, end] = [startOf(session), endOf(session)];
  return (
    <li className="flex gap-3.5 border-t border-line py-3.5">
      <OpenLink to={openOf(session)} tabIndex={-1} aria-hidden className="w-[92px] flex-shrink-0">
        <Poster
          event={posterOf(session)}
          mark={<PosterMark id={session.host_id} name={session.host} logo={session.logo} />}
          withTitle={false}
        />
      </OpenLink>
      <div className="flex min-w-0 flex-1 flex-col items-start break-words text-muted">
        <OpenLink
          to={openOf(session)}
          className="rounded text-14 font-semibold leading-[17px] text-ink max-md:text-15"
        >
          {session.title}
        </OpenLink>
        <p className="mt-0.5">{`${formatDay(start)}, ${formatBlockHours(start, end)}`}</p>
        <p className="line-clamp-1">{placeText(session.location)}</p>
        <p className="mb-2 text-faint">{session.reason}</p>
        <span className="mt-auto">
          <GoButton session={session} name={session.title} />
        </span>
      </div>
    </li>
  );
}

/** Up to three events when they are free, also in their own Google Calendar. */
function Events() {
  const { courses } = useSchedule();
  const { data: found = [] } = useResource(load, "suggested");
  const inOrder = found.toSorted((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const [first, last] = [inOrder[0], inOrder.at(-1)];
  const { sessions, loading } = useSessions(
    first ? first.day : "",
    last ? dayKey(addDays(fromKey(last.day), 1)) : "",
  );
  const own = sessions.filter(({ kind }) => kind === "own").map((s) => ({ ...s, going: true }));
  const shown = found.filter((session) => !overlapOf(session, own)).slice(0, SHOWN);
  if (loading || shown.length === 0) return null;
  return (
    <section className="mt-7 [&+div]:mt-0">
      <h2 className="heading mb-2.5">
        {withClasses(courses).length > 0 ? "Events when you're free" : "Upcoming events"}
      </h2>
      <ul>
        {inOrder
          .filter((session) => shown.includes(session))
          .map((session) => {
            const known = sessions.find((other) => keyOf(other) === keyOf(session));
            return <Event key={keyOf(session)} session={{ ...session, ...known }} />;
          })}
      </ul>
    </section>
  );
}

/** Asked once. Later it is in the account menu. */
function WeeklyEmail() {
  const mine = useMyEmails();
  if (!mine.emails?.is_on || mine.emails.week === undefined) return null;
  return (
    <div className="mt-7 border-y border-line">
      <EmailSwitches names={["week"]} {...mine} />
    </div>
  );
}

/** The end of setup, once: what they have, while their week fills in beside it, and somewhere to go. */
export default function SetupEnd() {
  const { user } = useAuth();
  const { courses, clubs } = useSchedule();
  const isMobile = useIsMobile();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  return (
    <SetupSheet
      footer={
        <div className={FOOTER}>
          <Button
            variant="primary"
            size="lg"
            className="flex-1"
            onClick={() => setSetupStep(user!.sub, "done")}
          >
            Get started
          </Button>
        </div>
      }
    >
      <h1
        ref={heading}
        tabIndex={-1}
        className="mt-5 text-balance break-words text-40 font-bold leading-10 tracking-tight outline-none condensed focus-visible:ring-0 focus-visible:ring-offset-0"
      >
        Welcome to CMU Cal{greet(user?.givenName)}
      </h1>
      <p className="mt-3 text-balance text-14 leading-5 text-muted">{haveText(courses, clubs)}</p>
      {isMobile && <SmallWeek />}
      <Events />
      <WeeklyEmail />
    </SetupSheet>
  );
}
