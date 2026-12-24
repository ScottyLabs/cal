"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useUser } from "~/context/UserContext";
import { useOrgColors } from "../hooks/useOrgColors";
import { coursePath } from "../utils/api/organizations";
import { NO_ORG_COLOR } from "../utils/orgColors";
import type { Organization } from "../utils/types";
import AddedEvents from "./AddedEvents";
import OrgRow from "./OrgRow";
import OrgSearch from "./OrgSearch";
import SectionPicker from "./SectionPicker";
import Button, { buttonClass } from "./ui/Button";
import { Empty, LoadError, Skeleton } from "./ui/States";

type SectionProps = { title: string; action?: ReactNode; children: ReactNode };

function Section({ title, action, children }: SectionProps) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="border-b border-line px-4 py-5 last:border-b-0 md:px-6"
    >
      <div className="mb-1 flex h-8 items-center justify-between">
        <h2 id={id} className="text-sm font-medium text-muted">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

type OrgSectionProps<Org> = {
  title: string;
  kind: "course" | "club";
  orgs: Org[];
  path: (org: Org) => string;
  detail?: (org: Org) => ReactNode;
  empty: string;
};

function OrgSection<Org extends Organization>({
  title,
  kind,
  orgs,
  path,
  detail,
  empty,
}: OrgSectionProps<Org>) {
  const { loading } = useUser();
  const colors = useOrgColors();
  const [adding, setAdding] = useState(false);

  return (
    <Section
      title={title}
      action={
        <Button
          variant="quiet"
          size="sm"
          className="-mr-3 max-md:h-11"
          aria-label={adding ? `Done adding ${kind}s` : `Add a ${kind}`}
          aria-expanded={adding}
          disabled={loading}
          onClick={() => setAdding(!adding)}
        >
          {adding ? "Done" : "Add"}
        </Button>
      }
    >
      {adding && <OrgSearch kind={kind} onClose={() => setAdding(false)} />}
      {loading ? (
        ["w-4/5", "w-3/5", "w-2/3"].map((width) => (
          <div key={width} className="flex h-11 items-center gap-3 md:h-9">
            <Skeleton className="h-4 w-4" />
            <Skeleton className={`h-4 ${width}`} />
          </div>
        ))
      ) : orgs.length > 0 ? (
        <ul>
          {orgs.map((org) => (
            <OrgRow
              key={org.org_id}
              org={org}
              href={path(org)}
              color={colors.get(org.org_id) ?? NO_ORG_COLOR}
            >
              {detail?.(org)}
            </OrgRow>
          ))}
        </ul>
      ) : (
        !adding && <Empty>{empty}</Empty>
      )}
    </Section>
  );
}

/** What is mine: the courses and clubs in the schedule, and the events added on their own. */
export default function ProfileSidebar() {
  const { courses, clubs, currentScheduleId, loading, failed, reloadSchedule } = useUser();
  const hasSchedule = loading || (currentScheduleId ?? -1) !== -1;

  return (
    <>
      {failed ? (
        <Section title="Courses and clubs">
          <LoadError onRetry={reloadSchedule}>Your schedule did not load.</LoadError>
        </Section>
      ) : hasSchedule ? (
        <>
          <OrgSection
            title="Courses"
            kind="course"
            orgs={courses}
            path={(course) => coursePath(course.name)}
            detail={(course) =>
              currentScheduleId && course.terms.length > 0 ? (
                <SectionPicker
                  scheduleId={currentScheduleId}
                  course={course}
                  onChange={reloadSchedule}
                />
              ) : undefined
            }
            empty="Add your courses to see class times here."
          />
          <OrgSection
            title="Clubs"
            kind="club"
            orgs={clubs}
            path={(club) => `/orgs/${club.org_id}`}
            empty="Add a club to see when it meets."
          />
        </>
      ) : (
        <Section title="Courses and clubs">
          <Empty
            action={
              <Button
                variant="primary"
                onClick={() => window.dispatchEvent(new Event("createSchedule"))}
              >
                Create schedule
              </Button>
            }
          >
            Create a schedule to add your courses and clubs.
          </Empty>
        </Section>
      )}
      <Section
        title="Events"
        action={
          <Link
            href="/explore"
            className={`${buttonClass({ variant: "quiet", size: "sm" })} -mr-3 max-md:h-11`}
          >
            Explore
          </Link>
        }
      >
        <AddedEvents />
      </Section>
    </>
  );
}
