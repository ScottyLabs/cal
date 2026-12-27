"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "~/context/AuthContext";
import { useCalendar, useOpenHost } from "~/context/CalendarContext";
import { useGcalEvents } from "~/context/GCalEventsContext";
import { useSchedule } from "~/context/ScheduleContext";
import { suggestClubs } from "../clubs/search";
import { useClubs } from "../hooks/useClubs";
import { useShowClasses } from "../hooks/useShowClasses";
import { shortName } from "../utils/api/organizations";
import { formatTimeRange } from "../utils/dateService";
import { findOrgs, toOption } from "../utils/orgSearch";
import { choiceOf, hasChoice, isUndecided } from "../utils/sections";
import { type Question, type SetupStep, useBackInSetup, useSetup } from "../utils/setup";
import type { ClubListing, Course } from "../utils/types";
import CourseSearch from "./CourseSearch";
import FollowButton from "./FollowButton";
import { ClubLogo, CourseNumber } from "./host/HostMark";
import Sections from "./host/Sections";
import ScanSchedule from "./ScanSchedule";
import SetupEnd from "./SetupEnd";
import Button from "./ui/Button";
import { SearchInput } from "./ui/Field";
import Icon from "./ui/Icon";
import PanelBody, { PanelFooter } from "./ui/PanelBody";
import Row, { Rows } from "./ui/Row";
import { Empty, LoadError, Skeleton } from "./ui/States";
import { useSubscribe } from "./frame/Account";
import GoogleAccess from "./GoogleAccess";
import { connectGoogle } from "./useConnectGoogle";
import { textLink } from "./ui/links";

const CLUBS_SHOWN = 10;
const ORDER: Question[] = ["courses", "clubs", "google"];
const TITLES = {
  courses: "Add your courses",
  clubs: "Follow clubs",
  google: "Connect Google Calendar",
  term: "Add your courses",
  add: "Add your courses",
};
const HINTS = {
  courses: "See your classes on your calendar.",
  clubs: "See their meetings and events on your calendar.",
  google: "",
  term: "See your classes on your calendar.",
  add: "See your classes on your calendar.",
};

const listFormat = new Intl.ListFormat("en-US");

const chosenOf = (terms: Course["terms"]) =>
  terms.flatMap(({ sections, chosen }) => sections.filter(({ name }) => chosen.includes(name)));

type CourseRowProps = { course: Course; isOpen: boolean; onToggle: () => void };

/** A course that was added, with its sections to choose from when open. */
function CourseRow({ course, isOpen, onToggle }: CourseRowProps) {
  const { unfollow } = useSchedule();
  const id = useId();
  const number = shortName(course.name);

  return (
    <li className="border-t border-line py-2.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <CourseNumber id={course.org_id} number={number} size={18} className="block" />
          <p className="truncate text-faint">{course.name.slice(number.length + 1)}</p>
        </div>
        <Button
          variant="faint"
          size="icon"
          className="-mr-2 -mt-1"
          aria-label={`Remove ${number}`}
          onClick={() => void unfollow(course.org_id)}
        >
          <Icon name="close" />
        </Button>
      </div>
      {hasChoice(course.terms) ? (
        <Button
          variant={isUndecided(course) ? "outline" : "quiet"}
          size="sm"
          className={`mt-1.5 ${isUndecided(course) ? "" : "-ml-[11px]"}`}
          aria-expanded={isOpen}
          aria-controls={id}
          aria-label={`${number}: ${choiceOf(course)}`}
          onClick={onToggle}
        >
          {choiceOf(course)}
          <Icon name="right" size={14} className={isOpen ? "-rotate-90" : "rotate-90"} />
        </Button>
      ) : (
        <p className="mt-1 text-muted">{choiceOf(course)}</p>
      )}
      <div id={id} className={isOpen ? "pb-2 pt-3" : ""}>
        {isOpen && (
          <Sections orgId={course.org_id} terms={course.terms} size="panel" isAskedAbove />
        )}
      </div>
    </li>
  );
}

function ClubRow({ club: { id, name, logo, about, next } }: { club: ClubListing }) {
  return (
    <Row
      isFlush
      mark={<ClubLogo id={id} name={name} logo={logo} size={30} />}
      title={name}
      end={<FollowButton orgId={id} name={name} />}
    >
      {about && <span className="line-clamp-2">{about}</span>}
      {next && (
        <span className="block text-faint">
          {`Next ${formatTimeRange(next.start_datetime, next.start_datetime, next.event_timezone, next.is_all_day)}`}
        </span>
      )}
    </Row>
  );
}

function ClubsStep() {
  const { clubs, failed, retry } = useClubs();
  const { user } = useAuth();
  const { followed } = useSchedule();
  const [query, setQuery] = useState("");
  const all = clubs ?? [];
  const suggested = useMemo(
    () => suggestClubs(clubs ?? [], user?.sub ?? "", CLUBS_SHOWN),
    [clubs, user?.sub],
  );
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
      {failed && <LoadError onRetry={retry}>Couldn't load clubs.</LoadError>}
      {!failed && !clubs && (
        <div aria-busy className="space-y-5 pt-4">
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-10 w-4/5" />
          ))}
        </div>
      )}
      <div className="mt-4">
        <Rows>
          {shown.map((club) => (
            <ClubRow key={club.id} club={club} />
          ))}
        </Rows>
      </div>
      {clubs && shown.length === 0 && <Empty>{`No clubs match "${query.trim()}"`}</Empty>}
    </>
  );
}

function Questions({ step }: { step: Question }) {
  const { go, stay, back } = useSetup();
  useBackInSetup(stay);
  const { courses, term } = useSchedule();
  const { day } = useCalendar();
  const { isGoogleConnected } = useGcalEvents();
  const show = useShowClasses();
  const heading = useRef<HTMLHeadingElement>(null);
  const seen = useRef(new Set<number>());
  const [openId, setOpenId] = useState<number>();
  const [isWarned, setIsWarned] = useState(false);
  const subscribe = useSubscribe();
  const isOnlyCourses = step === "term" || step === "add";
  const hasCourses = step === "courses" || isOnlyCourses;
  const undecided = hasCourses ? courses.filter(isUndecided) : [];
  const open = hasCourses && courses.find((course) => course.org_id === openId);
  const index = ORDER.indexOf(step);
  useOpenHost(open ? open.org_id : undefined);

  // Classes that they add are no reason to stop here.
  useEffect(() => {
    if (step !== "add") stay(step);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once it is shown
  }, []);

  // A course that was just added shows its classes, which can be weeks away, and what there is to choose.
  const isReady = day !== "";
  useEffect(() => {
    if (!isReady) return;
    const added = courses.filter((course) => !seen.current.has(course.org_id));
    seen.current = new Set(courses.map((course) => course.org_id));
    const last = added.findLast(isUndecided) ?? added.at(-1);
    if (!last) return;
    show(
      chosenOf(last.terms).length > 0
        ? chosenOf(last.terms)
        : last.terms.flatMap(({ sections }) => sections),
    );
    if (isUndecided(last)) setOpenId(last.org_id);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only for a course that was added
  }, [isReady, courses]);

  // The other steps start in their search box.
  useEffect(() => {
    if (step === "google") heading.current?.focus();
  }, [step]);

  const finish = () => {
    // Back to a week with classes, for those who looked around meanwhile.
    show(courses.flatMap(({ terms }) => chosenOf(terms)));
    go("welcome");
  };
  // Without a section none of its classes are on the calendar, which is easy to miss.
  const isWarning = isWarned && undecided.length > 0;
  const goOn = () => {
    if (undecided.length > 0 && !isWarned) {
      setIsWarned(true);
      setOpenId(undecided[0]!.org_id);
    } else go(isOnlyCourses ? "done" : ORDER[index + 1]!);
  };

  const addCourses = (
    <>
      <CourseSearch autoFocus />
      <div className="mb-4 mt-2">
        {courses.length === 0 && (
          <p className="mb-2 text-muted">
            Or upload a screenshot of your schedule in SIO, or the PDF from its Print page.
          </p>
        )}
        <ScanSchedule />
      </div>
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
  );
  const steps: Record<Question, ReactNode> = {
    courses: addCourses,
    term: addCourses,
    add: addCourses,
    clubs: <ClubsStep />,
    google: isGoogleConnected ? (
      <p>Google Calendar is connected.</p>
    ) : (
      <>
        <GoogleAccess />
        <p className="mt-6 border-t border-line pt-4 text-muted">
          Using Apple Calendar or Outlook?{" "}
          <button type="button" className={textLink} onClick={subscribe}>
            Add to another calendar
          </button>
        </p>
      </>
    ),
  };

  const footer = (
    <PanelFooter
      note={
        isWarning &&
        `Without a section, ${listFormat.format(undecided.map(({ name }) => shortName(name)))} won't be on your calendar.`
      }
      of={`${step} ${isWarning}`}
    >
      {index > 0 && (
        <Button variant="outline" size="lg" onClick={() => back(ORDER[index - 1]!)}>
          Back
        </Button>
      )}
      {step === "google" ? (
        <>
          <Button
            variant={isGoogleConnected ? "primary" : "outline"}
            size="lg"
            className="flex-1"
            onClick={finish}
          >
            {isGoogleConnected ? "Done" : "Not now"}
          </Button>
          {!isGoogleConnected && (
            <Button variant="primary" size="lg" className="flex-1" onClick={connectGoogle}>
              Connect
            </Button>
          )}
        </>
      ) : (
        <Button variant="primary" size="lg" className="flex-1" onClick={goOn}>
          {isWarning ? "Continue anyway" : isOnlyCourses ? "Done" : "Next"}
        </Button>
      )}
    </PanelFooter>
  );

  return (
    <PanelBody footer={footer}>
      <div className="flex h-8 items-center justify-between text-faint max-md:h-11">
        {isOnlyCourses ? term : `Step ${index + 1} of ${ORDER.length}`}
        {step !== "google" && (
          <Button variant="faint" size="sm" className="-mr-[11px]" onClick={() => go("done")}>
            {isOnlyCourses ? "Not now" : "Skip setup"}
          </Button>
        )}
      </div>
      <h1
        ref={heading}
        tabIndex={-1}
        className="title mt-1 outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
      >
        {TITLES[step]}
      </h1>
      {HINTS[step] && <p className="mt-1 text-muted">{HINTS[step]}</p>}
      <div className="mt-4">{steps[step]}</div>
    </PanelBody>
  );
}

/** What a new user does first, beside their calendar: courses, clubs, then Google Calendar. It ends with a welcome. In a new semester it is only the courses. */
export default function Setup({ step }: { step: SetupStep }) {
  return step === "welcome" ? <SetupEnd /> : <Questions step={step} />;
}
