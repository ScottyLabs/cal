"use client";

import { useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { retry } from "../../data/store";
import { useNow } from "../../hooks/useNow";
import { useOpen } from "../../hooks/useOpen";
import { formatStart } from "../../utils/calendarUtils";
import { addDays, dayKey } from "../../utils/days";
import { overAt, hasHours, hostIds, type Session, startOf } from "../../utils/session";
import { askFor } from "../../utils/sections";
import { shortName } from "../../utils/api/organizations";
import { weekday } from "../calendar/DayNumber";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import OpenLink from "../OpenLink";
import GlobalSearch from "../search/GlobalSearch";
import { askForCourses } from "../../utils/setup";
import Icon from "../ui/Icon";
import { textLink } from "../ui/links";
import { Skeleton } from "../ui/States";
import { Account, useManaged } from "./Account";
import { hrefFrom, PLACES, placeOf } from "./places";

const HOUR = 3_600_000;
/** Past the sidebar, and past the week as well. */
const SKIPS = [
  { to: "#main", name: "Skip to content" },
  { to: "#beside", name: "Skip to the side panel" },
];
const NEXT = "text-12 leading-[17px] text-muted";

/** When something of a host is next: "in 25 min", "3 PM" today, "Thu 3 PM" later. */
function Next({ session, now }: { session?: Session; now: Date }) {
  if (!session) return null;
  const start = startOf(session);
  const wait = start.getTime() - now.getTime();
  if (wait <= 0) return <span className={`${NEXT} font-semibold text-now`}>Now</span>;
  if (wait < HOUR) {
    const minutes = Math.ceil(wait / 60_000);
    return <span className={`${NEXT} font-semibold text-now`}>{`in ${minutes} min`}</span>;
  }
  const isToday = dayKey(start) === dayKey(now);
  return (
    <span className={NEXT}>{`${isToday ? "" : `${weekday(start)} `}${formatStart(start)}`}</span>
  );
}

/** The next thing of each course and club: for a course only what the person goes to. */
function useNextOfHosts(now: Date) {
  const { sessions } = useSessions(dayKey(now), dayKey(addDays(now, 7)));
  return useMemo(() => {
    const next = new Map<number, Session>();
    for (const session of sessions) {
      const isTheirs = session.kind === "event" || session.going;
      if (!isTheirs || session.canceled || !hasHours(session) || overAt(session) <= now) continue;
      for (const id of hostIds(session)) {
        const first = next.get(id);
        if (!first || startOf(session) < startOf(first)) next.set(id, session);
      }
    }
    return next;
  }, [sessions, now]);
}

type TitleProps = { title: string; href: string; add: string; onAdd?: () => void };

function SectionTitle({ title, href, add, onAdd }: TitleProps) {
  return (
    <div className="mb-1.5 mt-[22px] flex h-5 items-center text-12 text-faint">
      <h2>{title}</h2>
      <Link
        href={href}
        aria-label={add}
        onClick={onAdd}
        className="-m-1.5 ml-auto rounded-control p-1.5 hover:text-ink"
      >
        <Icon name="plus" />
      </Link>
    </div>
  );
}

/** The clubs come with the courses, below however many there are. */
function HostsLoading() {
  return (
    <div aria-busy className="arrives space-y-3 pt-1.5">
      {[0, 1, 2, 3].map((row) => (
        <Skeleton key={row} className="h-[33px]" />
      ))}
    </div>
  );
}

const ROW =
  "group -mx-1.5 flex items-center gap-[13px] rounded-control p-1.5 hover:bg-fill aria-[current=true]:bg-fill-strong";

/** The courses that the person helps to run, then the others they follow. */
function useYourCourses() {
  const { courses, loading } = useSchedule();
  const { managed, isWaiting } = useManaged();
  const own = managed
    .filter(({ type }) => type === "COURSE")
    .map(({ id, name }) => ({ id, name, about: "You manage this" }));
  const others = courses
    .filter(({ org_id }) => !own.some(({ id }) => id === org_id))
    .map((course) => {
      const title = course.name.slice(shortName(course.name).length + 1);
      const left = course.terms.find(({ needs }) => needs);
      const about = left ? askFor(left) : title;
      return { id: course.org_id, name: course.name, about };
    });
  return { courses: loading || isWaiting ? undefined : [...own, ...others] };
}

/** The clubs that the person helps to run, then the others they follow. */
function useYourClubs() {
  const { clubs, loading } = useSchedule();
  const { managed, isWaiting } = useManaged();
  const own = managed
    .filter(({ type }) => type !== "COURSE")
    .map(({ id, name, logo }) => ({ id, name, logo, isManaged: true }));
  const others = clubs
    .filter(({ org_id }) => !own.some(({ id }) => id === org_id))
    .map(({ org_id, name, logo }) => ({ id: org_id, name, logo, isManaged: false }));
  // They come first, so the others wait for them.
  return { clubs: loading || isWaiting ? undefined : [...own, ...others] };
}

/** Where to go, the courses and clubs of the person with what is next in each, and at its foot who they are. */
export default function Sidebar() {
  const pathname = usePathname();
  const { courses } = useYourCourses();
  const { clubs } = useYourClubs();
  const { failed } = useSchedule();
  const { open } = useOpen();
  const now = useNow();
  const next = useNextOfHosts(now);

  return (
    <aside className="relative flex min-h-0 flex-col pl-3.5 pr-3 pt-1.5">
      {SKIPS.map(({ to, name }) => (
        <a
          key={to}
          href={to}
          className="sr-only z-10 rounded-control bg-ink font-semibold text-surface focus:not-sr-only focus:absolute focus:left-3 focus:top-2.5 focus:px-3 focus:py-2"
          onClick={(e) => {
            // The address already says what is open.
            e.preventDefault();
            document.querySelector<HTMLElement>(to)?.focus();
          }}
        >
          {name}
        </a>
      ))}
      <div className="flex h-[38px] flex-shrink-0 items-center">
        <Link href="/" className="flex items-center gap-[9px] rounded-control">
          <img src="/logo.svg" alt="" className="h-[21px] w-[21px]" />
          <span className="text-15 font-bold tracking-snug narrow">CMU Cal</span>
        </Link>
      </div>
      <div className="-mx-1 mb-3 mt-2">
        <GlobalSearch />
      </div>
      <nav aria-label="Main">
        {PLACES.map(({ href, label, icon }) => (
          <Link
            key={href}
            href={hrefFrom(pathname, href)}
            // With all of the page, so that it opens at once, and without a connection.
            prefetch
            aria-current={placeOf(pathname) === href ? "page" : undefined}
            className="flex h-8 items-center gap-2.5 rounded-control text-14 font-medium text-muted hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink"
          >
            <Icon name={icon} strokeWidth={placeOf(pathname) === href ? 2 : 1.5} />
            {label}
          </Link>
        ))}
      </nav>

      <div className="relative no-scrollbar -mx-2.5 min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        <SectionTitle
          title="Your courses"
          href="/courses"
          add="Add courses"
          onAdd={() => askForCourses("/courses")}
        />
        {!courses && <HostsLoading />}
        <ul>
          {courses?.map(({ id, name, about }) => {
            const number = shortName(name);
            return (
              <li key={id}>
                <OpenLink
                  to={{ kind: "course", number }}
                  aria-current={open?.kind === "course" && open.number === number}
                  className={ROW}
                >
                  <span className="min-w-0 flex-1">
                    <CourseNumber id={id} number={number} size={17} className="block" />
                    <span className="mt-px block truncate text-12 leading-[15px] text-faint group-aria-[current=true]:text-muted">
                      {about}
                    </span>
                  </span>
                  <span className="self-start">
                    <Next session={next.get(id)} now={now} />
                  </span>
                </OpenLink>
              </li>
            );
          })}
        </ul>

        {failed && (
          <p className="text-muted">
            Couldn't load your courses and clubs.{" "}
            <button type="button" className={textLink} onClick={retry}>
              Try again
            </button>
          </p>
        )}

        {clubs && (clubs.length > 0 || !failed) && (
          <SectionTitle title="Your clubs" href="/clubs" add="Browse clubs" />
        )}
        <ul>
          {clubs?.map(({ id, name, logo, isManaged }) => (
            <li key={id}>
              <OpenLink
                to={{ kind: "club", id }}
                aria-current={open?.kind === "club" && open.id === id}
                className={ROW}
              >
                <ClubLogo id={id} name={name} logo={logo} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-[13px]">
                    <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
                    <Next session={next.get(id)} now={now} />
                  </span>
                  {isManaged && (
                    <span className="block text-12 leading-[15px] text-faint group-aria-[current=true]:text-muted">
                      You manage this
                    </span>
                  )}
                </span>
              </OpenLink>
            </li>
          ))}
        </ul>
      </div>
      <Account />
    </aside>
  );
}
