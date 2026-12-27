"use client";

import { useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useNow } from "../../hooks/useNow";
import { useOpen } from "../../hooks/useOpen";
import { useResource } from "../../hooks/useResource";
import { formatStart } from "../../utils/calendarUtils";
import { addDays, dayKey } from "../../utils/days";
import { endOf, hasHours, hostIds, type Session, startOf } from "../../utils/session";
import { isUndecided } from "../../utils/sections";
import { getCounts, shortName } from "../../utils/api/organizations";
import { weekday } from "../calendar/DayNumber";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import OpenLink from "../OpenLink";
import GlobalSearch from "../search/GlobalSearch";
import Icon from "../ui/Icon";
import { Skeleton } from "../ui/States";
import { Account } from "./Account";
import { hrefFrom, PLACES, placeOf } from "./places";
import ThemeButton from "./ThemeButton";

const HOUR = 3_600_000;
const NEXT = "text-12 leading-[17px] text-muted";

/** When something of a host is next: "25 min", "3 PM" today, "Thu 3 PM" later. */
function Next({ session, now }: { session?: Session; now: Date }) {
  if (!session) return null;
  const start = startOf(session);
  const wait = start.getTime() - now.getTime();
  if (wait <= 0) return <span className={`${NEXT} font-semibold text-now`}>Now</span>;
  if (wait < HOUR) {
    const minutes = Math.ceil(wait / 60_000);
    return <span className={`${NEXT} font-semibold text-now`}>{`${minutes} min`}</span>;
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
      if (!isTheirs || !hasHours(session) || endOf(session) <= now) continue;
      for (const id of hostIds(session)) {
        const first = next.get(id);
        if (!first || startOf(session) < startOf(first)) next.set(id, session);
      }
    }
    return next;
  }, [sessions, now]);
}

function SectionTitle({ title, href, add }: { title: string; href: string; add: string }) {
  return (
    <div className="mb-1.5 mt-[22px] flex h-5 items-center text-12 text-faint">
      <h2>{title}</h2>
      <Link
        href={href}
        aria-label={add}
        className="-m-1.5 ml-auto rounded-control p-1.5 hover:text-ink"
      >
        <Icon name="plus" />
      </Link>
    </div>
  );
}

function HostsLoading({ rows, height }: { rows: number; height: string }) {
  return (
    <div aria-busy className="arrives space-y-3 pt-1.5">
      {Array.from({ length: rows }, (_, row) => (
        <Skeleton key={row} className={height} />
      ))}
    </div>
  );
}

const ROW =
  "group -mx-1.5 flex items-center gap-[13px] rounded-control p-1.5 hover:bg-fill aria-[current=true]:bg-fill-strong";

/** Where to go, and the courses and clubs the person follows with what is next in each. */
export default function Sidebar() {
  const pathname = usePathname();
  const { courses, clubs, loading } = useSchedule();
  const { open } = useOpen();
  const now = useNow();
  const next = useNextOfHosts(now);
  const { data: counts } = useResource(getCounts, "all");
  const countOf: Record<string, number | undefined> = {
    "/courses": counts?.courses,
    "/clubs": counts?.clubs,
  };

  return (
    <aside className="relative no-scrollbar flex min-h-0 flex-col overflow-y-auto pb-1 pl-3.5 pr-3 pt-1.5">
      <a
        href="#main"
        className="sr-only z-10 rounded-control bg-ink font-semibold text-surface focus:not-sr-only focus:absolute focus:left-3 focus:top-2.5 focus:px-3 focus:py-2"
        onClick={(e) => {
          // The address already says what is open.
          e.preventDefault();
          document.querySelector<HTMLElement>("#main")?.focus();
        }}
      >
        Skip to content
      </a>
      <div className="flex h-[38px] flex-shrink-0 items-center">
        <Link href="/" className="flex items-center gap-[9px] rounded-control">
          <img src="/logo.svg" alt="" className="h-[21px] w-[21px]" />
          <span className="text-15 font-bold tracking-snug narrow">CMU Cal</span>
        </Link>
        <ThemeButton />
      </div>
      <div className="-mx-1 mb-3 mt-2">
        <GlobalSearch />
      </div>
      <nav aria-label="Main">
        {PLACES.map(({ href, label, icon }) => (
          <Link
            key={href}
            href={hrefFrom(pathname, href)}
            aria-current={placeOf(pathname) === href ? "page" : undefined}
            className="flex h-[31px] items-center gap-2.5 rounded-control text-14 font-medium text-muted hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink"
          >
            <Icon name={icon} strokeWidth={placeOf(pathname) === href ? 2 : 1.5} />
            {label}
            <span className="ml-auto text-12 font-normal text-faint">
              {countOf[href]?.toLocaleString()}
            </span>
          </Link>
        ))}
      </nav>

      <SectionTitle title="Your courses" href="/courses" add="Browse courses" />
      {loading && <HostsLoading rows={4} height="h-[33px]" />}
      <ul>
        {courses.map((course) => {
          const number = shortName(course.name);
          return (
            <li key={course.org_id}>
              <OpenLink
                to={{ kind: "course", number }}
                aria-current={open?.kind === "course" && open.number === number}
                className={ROW}
              >
                <span className="min-w-0 flex-1">
                  <CourseNumber id={course.org_id} number={number} size={17} className="block" />
                  <span className="mt-px block truncate text-12 leading-[15px] text-faint group-aria-[current=true]:text-muted">
                    {isUndecided(course)
                      ? "Choose your section"
                      : course.name.slice(number.length + 1)}
                  </span>
                </span>
                <span className="self-start">
                  <Next session={next.get(course.org_id)} now={now} />
                </span>
              </OpenLink>
            </li>
          );
        })}
      </ul>

      <SectionTitle title="Your clubs" href="/clubs" add="Browse clubs" />
      {loading && <HostsLoading rows={2} height="h-7" />}
      <ul>
        {clubs.map((club) => (
          <li key={club.org_id}>
            <OpenLink
              to={{ kind: "club", id: club.org_id }}
              aria-current={open?.kind === "club" && open.id === club.org_id}
              className={ROW}
            >
              <ClubLogo id={club.org_id} name={club.name} logo={club.logo} size={28} />
              <span className="min-w-0 flex-1 truncate font-semibold">{club.name}</span>
              <Next session={next.get(club.org_id)} now={now} />
            </OpenLink>
          </li>
        ))}
      </ul>
      <Account />
    </aside>
  );
}
