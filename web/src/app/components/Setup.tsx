"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import dayjs from "dayjs";
import Link from "next/link";
import { useAuth } from "~/context/AuthContext";
import type { SavedOccurrence } from "~/context/EventStateContext";
import { useGcalEvents } from "~/context/GCalEventsContext";
import { useUser } from "~/context/UserContext";
import { useOrgColors } from "../hooks/useOrgColors";
import { fetchEvents } from "../utils/api/events";
import { coursePath } from "../utils/api/organizations";
import { formatTimeRange } from "../utils/dateService";
import { NO_ORG_COLOR } from "../utils/orgColors";
import { setSetupStep, type SetupStep } from "../utils/setup";
import type { Course, Organization } from "../utils/types";
import OrgRow from "./OrgRow";
import OrgSearch from "./OrgSearch";
import SectionPicker from "./SectionPicker";
import Button from "./ui/Button";
import { LoadError, Skeleton } from "./ui/States";
import { connectGoogle, GoogleAccess } from "./useConnectGoogle";

/** What the calendar beside the setup shows on top of the schedule. */
export type SetupView = { date?: string; preview?: SavedOccurrence[] };

type SetupProps = {
  step: SetupStep;
  view: SetupView;
  onView: (change: (view: SetupView) => SetupView) => void;
};

const CLUBS_SHOWN = 8;
const ORDER: SetupStep[] = ["courses", "clubs", "google"];
const TITLES = {
  courses: "Add your courses",
  clubs: "Find a club",
  google: "Use it with Google Calendar",
};
const HINTS = {
  courses: "Choose your section, and its times go on your calendar.",
  clubs: "One you are in, or one you are curious about.",
  google: "",
};

/** A date in the first week that shows `org`, or `shown` when that week already does. */
function weekOf(org: Organization, shown?: string) {
  const starts = Object.values(org.events)
    .flat()
    .map((event) => dayjs(event.start_datetime))
    .filter((start) => start.isAfter(dayjs()))
    .sort((a, b) => a.valueOf() - b.valueOf());
  if (starts.some((start) => start.isSame(dayjs(shown), "week"))) return shown;
  const next = starts.find((start) => start.isAfter(dayjs(shown))) ?? starts[0];
  return next?.toISOString() ?? shown;
}

function CourseRow({ course }: { course: Course }) {
  const { currentScheduleId, reloadSchedule } = useUser();
  const color = useOrgColors().get(course.org_id) ?? NO_ORG_COLOR;
  return (
    <OrgRow org={course} href={coursePath(course.name)} color={color}>
      {currentScheduleId && course.terms.length > 0 ? (
        <SectionPicker scheduleId={currentScheduleId} course={course} onChange={reloadSchedule} />
      ) : undefined}
    </OrgRow>
  );
}

function ClubRow({ event }: { event: SavedOccurrence }) {
  const { clubs, addOrg, removeOrg } = useUser();
  const color = useOrgColors().get(event.org_id);
  const [busy, setBusy] = useState(false);
  const added = clubs.some((club) => club.org_id === event.org_id);

  const toggle = async () => {
    setBusy(true);
    await (added ? removeOrg : addOrg)(event.org_id);
    setBusy(false);
  };

  return (
    <li className="flex items-start gap-3 border-b border-line py-3 text-sm last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-2 font-medium">
          {color && (
            <span
              className="h-2 w-2 flex-shrink-0 rounded-full"
              style={{ backgroundColor: color }}
            />
          )}
          <Link href={`/orgs/${event.org_id}`} className="min-w-0 break-words hover:underline">
            {event.org}
          </Link>
        </p>
        <p className="mt-0.5 break-words text-[13px] text-muted">{event.title}</p>
        <p className="text-[13px] text-muted">
          {formatTimeRange(
            event.start_datetime,
            event.end_datetime,
            event.event_timezone,
            event.is_all_day,
          )}
        </p>
      </div>
      <Button
        size="sm"
        className="max-md:h-11"
        aria-label={`${added ? "Remove" : "Add"} ${event.org}`}
        disabled={busy}
        onClick={() => void toggle()}
      >
        {added ? "Remove" : "Add"}
      </Button>
    </li>
  );
}

/** Clubs with something coming up from the week of `date` on, each with its next event. */
function ClubsStep({ date, onPreview }: { date?: string; onPreview: SetupProps["onView"] }) {
  const { clubs } = useUser();
  const colors = useOrgColors();
  const [events, setEvents] = useState<SavedOccurrence[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Adding a club can move the calendar, which must not change the list under the cursor.
  const [from] = useState(() => {
    const week = dayjs(date).startOf("week");
    return (week.isAfter(dayjs()) ? week : dayjs()).format("YYYY-MM-DD");
  });

  useEffect(() => {
    const request = new AbortController();
    setFailed(false);
    fetchEvents(
      { term: "", tags: "", start_date: from, end_date: "", event_type: "CLUB", page: 1 },
      request.signal,
    )
      .then((found) => {
        const hosts = found.events.map((event) => event.org_id);
        const preview = found.events
          .filter((event, i) => hosts.indexOf(event.org_id) === i)
          .slice(0, CLUBS_SHOWN)
          // Negative, because these are ids of events and the calendar's are of occurrences.
          .map(
            (event) =>
              ({ ...event, id: -event.id, event_id: event.id }) as unknown as SavedOccurrence,
          );
        setEvents(preview);
        onPreview((view) => ({ ...view, preview }));
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true);
      });
    return () => request.abort();
  }, [from, attempt, onPreview]);

  const others = clubs.filter((club) => !events?.some((event) => event.org_id === club.org_id));

  return (
    <>
      <OrgSearch kind="club" onClose={() => undefined} />
      <ul>
        {others.map((club) => (
          <OrgRow
            key={club.org_id}
            org={club}
            href={`/orgs/${club.org_id}`}
            color={colors.get(club.org_id) ?? NO_ORG_COLOR}
          />
        ))}
      </ul>
      {events?.length !== 0 && (
        <h2 className="mt-5 border-t border-line pt-5 text-sm font-medium text-muted">Coming up</h2>
      )}
      {failed && (
        <LoadError onRetry={() => setAttempt(attempt + 1)}>The clubs did not load.</LoadError>
      )}
      {!events && !failed && (
        <div className="space-y-6 py-4">
          {["w-1/2", "w-2/3", "w-2/5"].map((width) => (
            <div key={width} className="space-y-2">
              <Skeleton className={`h-4 ${width}`} />
              <Skeleton className="h-4 w-4/5" />
            </div>
          ))}
        </div>
      )}
      <ul>
        {events?.map((event) => (
          <ClubRow key={event.org_id} event={event} />
        ))}
      </ul>
    </>
  );
}

/** What a new user does first, beside their calendar: courses, clubs, then Google Calendar. */
export default function Setup({ step, view, onView }: SetupProps) {
  const { user } = useAuth();
  const { courses, clubs } = useUser();
  const { isGoogleConnected } = useGcalEvents();
  const heading = useRef<HTMLHeadingElement>(null);
  const seen = useRef(new Set<number>());
  const index = ORDER.indexOf(step);

  // Each choice appears on the calendar, which may have to move to it: classes can be weeks away. A course can have none until its section is chosen.
  useEffect(() => {
    const orgs = [...courses, ...clubs].filter((org) => Object.values(org.events).flat().length);
    const added = orgs.find((org) => !seen.current.has(org.org_id));
    seen.current = new Set(orgs.map((org) => org.org_id));
    if (added) onView((now) => ({ ...now, date: weekOf(added, now.date) }));
  }, [courses, clubs, onView]);

  // The other steps start in their search box.
  useEffect(() => {
    if (step === "google") heading.current?.focus();
  }, [step]);

  const go = (next: SetupStep | "done") => {
    onView(({ date }) => ({ date }));
    setSetupStep(user!.sub, next);
  };

  const steps: Record<SetupStep, ReactNode> = {
    courses: (
      <>
        <OrgSearch kind="course" onClose={() => undefined} />
        <ul>
          {courses.map((course) => (
            <CourseRow key={course.org_id} course={course} />
          ))}
        </ul>
      </>
    ),
    clubs: <ClubsStep date={view.date} onPreview={onView} />,
    google: isGoogleConnected ? (
      <p className="text-sm">
        Connected. Single events you add are copied to your CMUCal calendar in Google.
      </p>
    ) : (
      <GoogleAccess />
    ),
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
