"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useAuth } from "~/context/AuthContext";
import { useGcalEvents } from "~/context/GCalEventsContext";
import { useSchedule } from "~/context/ScheduleContext";
import { coursePath } from "../utils/api/organizations";
import { setSetupStep, type SetupStep } from "../utils/setup";
import HostRow from "./HostRow";
import OrgSearch from "./OrgSearch";
import SectionPicker from "./SectionPicker";
import Button from "./ui/Button";
import { connectGoogle, GoogleAccess } from "./useConnectGoogle";

const ORDER: SetupStep[] = ["courses", "clubs", "google"];
const TITLES = {
  courses: "Add your courses",
  clubs: "Follow clubs",
  google: "Use it with Google Calendar",
};
const HINTS = {
  courses: "Choose your section, and its times go on your calendar.",
  clubs: "What they hold shows up around your classes.",
  google: "",
};

/** What a new user does first, beside their calendar: courses, clubs, then Google Calendar. */
export default function Setup({ step }: { step: SetupStep }) {
  const { user } = useAuth();
  const { courses, clubs, currentScheduleId, reloadSchedule } = useSchedule();
  const { isGoogleConnected } = useGcalEvents();
  const heading = useRef<HTMLHeadingElement>(null);
  const index = ORDER.indexOf(step);

  // The other steps start in their search box.
  useEffect(() => {
    if (step === "google") heading.current?.focus();
  }, [step]);

  const go = (next: SetupStep | "done") => setSetupStep(user!.sub, next);

  const steps: Record<SetupStep, ReactNode> = {
    courses: (
      <>
        <OrgSearch kind="course" onClose={() => undefined} />
        <ul className="space-y-1">
          {courses.map((course) => (
            <li key={course.org_id}>
              <ul>
                <HostRow orgId={course.org_id} name={course.name} href={coursePath(course.name)}>
                  {null}
                </HostRow>
              </ul>
              <div className="pl-7">
                <SectionPicker
                  scheduleId={currentScheduleId!}
                  course={course}
                  onChange={reloadSchedule}
                />
              </div>
            </li>
          ))}
        </ul>
      </>
    ),
    clubs: (
      <>
        <OrgSearch kind="club" onClose={() => undefined} />
        <ul>
          {clubs.map((club) => (
            <HostRow
              key={club.org_id}
              orgId={club.org_id}
              name={club.name}
              href={`/clubs/${club.org_id}`}
            >
              {null}
            </HostRow>
          ))}
        </ul>
      </>
    ),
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
