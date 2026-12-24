"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { FiChevronDown, FiX } from "react-icons/fi";
import { useAuth } from "~/context/AuthContext";
import { useCalendar, useLens } from "~/context/CalendarContext";
import { useGcalEvents } from "~/context/GCalEventsContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useClubs } from "../hooks/useClubs";
import { useOrgColors } from "../hooks/useOrgColors";
import { useShowClasses } from "../hooks/useShowClasses";
import { shortName } from "../utils/api/organizations";
import { formatTimeRange } from "../utils/dateService";
import { findOrgs, toOption } from "../utils/orgSearch";
import { choiceOf, hasChoice, isUndecided } from "../utils/sections";
import { setSetupStep, type SetupStep } from "../utils/setup";
import type { ClubListing, Course } from "../utils/types";
import CourseSearch from "./CourseSearch";
import FollowButton from "./FollowButton";
import OrgName from "./OrgName";
import SectionPicker from "./SectionPicker";
import Button from "./ui/Button";
import { SearchInput } from "./ui/Field";
import { Empty, LoadError, Skeleton } from "./ui/States";
import { connectGoogle, GoogleAccess } from "./useConnectGoogle";

const CLUBS_SHOWN = 10;
const ORDER: SetupStep[] = ["courses", "clubs", "google"];
const TITLES = {
  courses: "Add your courses",
  clubs: "Follow clubs",
  google: "Use it with Google Calendar",
};
const HINTS = {
  courses: "Choose your sections, and your classes are in your week.",
  clubs: "See what they hold, and go when you like.",
  google: "",
};

type CourseRowProps = { course: Course; isOpen: boolean; onToggle: () => void };

/** A course that was added, with its sections to choose from when open. */
function CourseRow({ course, isOpen, onToggle }: CourseRowProps) {
  const { unfollow } = useSchedule();
  const color = useOrgColors().get(course.org_id);
  const id = useId();

  return (
    <li className="py-2">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full"
          style={{ background: color }}
        />
        <p className="min-w-0 flex-1 break-words text-[15px] leading-snug">
          <OrgName name={course.name} />
        </p>
        <Button
          variant="quiet"
          size="icon"
          className="-mr-2 -mt-1.5 max-md:h-11 max-md:w-11"
          aria-label={`Unfollow ${shortName(course.name)}`}
          onClick={() => void unfollow(course.org_id)}
        >
          <FiX size={16} />
        </Button>
      </div>
      <div className="pl-[22px]">
        {hasChoice(course.terms) ? (
          <Button
            variant={isUndecided(course) ? "neutral" : "quiet"}
            size="sm"
            className={`mt-1 max-md:h-11 ${isUndecided(course) ? "" : "-ml-3"}`}
            aria-expanded={isOpen}
            aria-controls={id}
            aria-label={`${shortName(course.name)}: ${choiceOf(course)}`}
            onClick={onToggle}
          >
            {choiceOf(course)}
            <FiChevronDown aria-hidden size={16} className={isOpen ? "rotate-180" : ""} />
          </Button>
        ) : (
          <p className="text-[13px] text-muted">{choiceOf(course)}</p>
        )}
      </div>
      <div id={id} className={isOpen ? "pb-3 pt-3" : ""}>
        {isOpen && <SectionPicker orgId={course.org_id} terms={course.terms} />}
      </div>
    </li>
  );
}

function ClubRow({ club: { id, name, about, next } }: { club: ClubListing }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <div className="min-w-0 flex-1 break-words text-[13px] leading-5 text-muted">
        <p className="text-[15px] font-medium leading-snug text-ink">{name}</p>
        {about && <p className="line-clamp-2 text-ink">{about}</p>}
        <p>
          {next
            ? `Next: ${next.title}, ${formatTimeRange(next.start_datetime, next.start_datetime, next.event_timezone, next.is_all_day)}`
            : "Nothing scheduled"}
        </p>
      </div>
      <FollowButton orgId={id} name={name} />
    </li>
  );
}

function ClubsStep() {
  const { clubs, failed, retry } = useClubs();
  const { followed } = useSchedule();
  const [query, setQuery] = useState("");
  const all = clubs ?? [];
  const suggested = all.slice(0, CLUBS_SHOWN);
  const found = findOrgs(
    all.map(({ id, name, tags, about }) => toOption(id, name, [...tags, about].join(" "))),
    query,
  ).map(({ id }) => all.find((club) => club.id === id)!);
  // Those found by searching stay in sight, and following one of the others does not move it.
  const chosen = all.filter((club) => followed.has(club.id) && !suggested.includes(club));
  const shown = query.trim() ? found : [...chosen, ...suggested];

  return (
    <>
      <SearchInput
        label="Search clubs"
        placeholder="Search clubs"
        autoFocus
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {failed && <LoadError onRetry={retry}>Could not load clubs.</LoadError>}
      {!failed && !clubs && (
        <div aria-busy className="space-y-5 pt-4">
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-10 w-4/5" />
          ))}
        </div>
      )}
      <ul className="mt-2">
        {shown.map((club) => (
          <ClubRow key={club.id} club={club} />
        ))}
      </ul>
      {clubs && shown.length === 0 && <Empty>No clubs found.</Empty>}
    </>
  );
}

/** What a new user does first, beside their calendar: courses, clubs, then Google Calendar. */
export default function Setup({ step }: { step: SetupStep }) {
  const { user } = useAuth();
  const { courses } = useSchedule();
  const { day } = useCalendar();
  const { isGoogleConnected } = useGcalEvents();
  const show = useShowClasses();
  const heading = useRef<HTMLHeadingElement>(null);
  const seen = useRef(new Set<number>());
  const [openId, setOpenId] = useState<number>();
  const open = step === "courses" && courses.find((course) => course.org_id === openId);
  const index = ORDER.indexOf(step);
  useLens(open ? { host: open.org_id } : step === "clubs" ? "clubs" : "courses");

  // A course that was just added shows its classes, which can be weeks away, and what there is to choose.
  const isReady = day !== "";
  useEffect(() => {
    if (!isReady) return;
    const added = courses.filter((course) => !seen.current.has(course.org_id));
    seen.current = new Set(courses.map((course) => course.org_id));
    const last = added.filter(isUndecided).at(-1) ?? added.at(-1);
    if (!last) return;
    show(
      last.terms.flatMap(({ sections, chosen }) => {
        const own = sections.filter(({ name }) => chosen.includes(name));
        return own.length > 0 ? own : sections;
      }),
    );
    if (isUndecided(last)) setOpenId(last.org_id);
  }, [isReady, courses]);

  // The other steps start in their search box.
  useEffect(() => {
    if (step === "google") heading.current?.focus();
  }, [step]);

  const go = (next: SetupStep | "done") => setSetupStep(user!.sub, next);

  const steps: Record<SetupStep, ReactNode> = {
    courses: (
      <>
        <CourseSearch autoFocus />
        <ul>
          {/* The one just added is next to the search box. */}
          {[...courses].reverse().map((course) => (
            <CourseRow
              key={course.org_id}
              course={course}
              isOpen={course === open}
              onToggle={() => setOpenId(course === open ? undefined : course.org_id)}
            />
          ))}
        </ul>
      </>
    ),
    clubs: <ClubsStep />,
    google: isGoogleConnected ? <p className="text-sm">Connected.</p> : <GoogleAccess />,
  };

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6">
        <div className="flex h-8 items-center justify-between text-[13px] text-muted">
          Step {index + 1} of {ORDER.length}
          {step !== "google" && (
            <Button variant="quiet" size="sm" className="-mr-3" onClick={() => go("done")}>
              Skip setup
            </Button>
          )}
        </div>
        <h1 ref={heading} tabIndex={-1} className="mt-1 text-xl font-medium outline-none">
          {TITLES[step]}
        </h1>
        <p className="mb-4 mt-1 text-sm text-muted">{HINTS[step]}</p>
        {steps[step]}
      </div>
      <div className="flex flex-shrink-0 justify-end gap-2 border-t border-line px-4 py-3 md:px-6">
        {index > 0 && (
          <Button className="mr-auto max-md:h-11" onClick={() => go(ORDER[index - 1]!)}>
            Back
          </Button>
        )}
        {step === "google" ? (
          <>
            <Button
              variant={isGoogleConnected ? "primary" : "neutral"}
              className="max-md:h-11"
              onClick={() => go("done")}
            >
              {isGoogleConnected ? "Done" : "Not now"}
            </Button>
            {!isGoogleConnected && (
              <Button variant="primary" className="max-md:h-11" onClick={connectGoogle}>
                Connect
              </Button>
            )}
          </>
        ) : (
          <Button variant="primary" className="max-md:h-11" onClick={() => go(ORDER[index + 1]!)}>
            Next
          </Button>
        )}
      </div>
    </div>
  );
}
