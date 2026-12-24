"use client";

import { type ReactNode, useEffect } from "react";
import Link from "next/link";
import { notFound, useParams, useRouter } from "next/navigation";
import { FiChevronLeft } from "react-icons/fi";
import DetailPage from "@components/DetailPage";
import EventRow from "@components/EventRow";
import ScheduleButton from "@components/ScheduleButton";
import { buttonClass } from "@components/ui/Button";
import { LoadError, Skeleton } from "@components/ui/States";
import type { SavedOccurrence } from "~/context/EventStateContext";
import { useClubs } from "../../hooks/useClubs";
import { useOrgColors } from "../../hooks/useOrgColors";
import { useResource } from "../../hooks/useResource";
import { coursePath, getOrgSummary } from "../../utils/api/organizations";
import { formatTimeRange } from "../../utils/dateService";
import { toEvent } from "../../utils/event";
import { groupMeetings, type Meeting } from "../../utils/meetings";
import type { OrgSummary } from "../../utils/types";

const DATES_SHOWN = 3;
const RECENT_SHOWN = 5;
const SIMILAR_SHOWN = 4;

const day = (event: SavedOccurrence) =>
  formatTimeRange(event.start_datetime, event.start_datetime, event.event_timezone, true);

const when = (event: SavedOccurrence) =>
  formatTimeRange(event.start_datetime, event.end_datetime, event.event_timezone, event.is_all_day);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 border-t border-line pt-5">
      <h2 className="text-sm font-medium text-muted">{title}</h2>
      {children}
    </section>
  );
}

function Rhythm({ rhythm }: Pick<Meeting<SavedOccurrence>, "rhythm">) {
  return rhythm.map(({ days, hours }) => (
    <p key={days + hours}>
      {days}
      {hours && (
        <>
          , <span className="whitespace-nowrap">{hours}</span>
        </>
      )}
    </p>
  ));
}

// TartanConnect's own labels, which its import keeps in the description.
function welcome(event: SavedOccurrence) {
  const labels = event.description?.split(", ") ?? [];
  const notes = [
    labels.includes("Open to Non-Members") && "open to non-members",
    labels.includes("Free Food") && "free food",
  ].filter((note) => note !== false);
  const text = notes.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function UpcomingRow({ meeting }: { meeting: Meeting<SavedOccurrence> }) {
  const { next, rhythm, dates } = meeting;
  return (
    <EventRow
      event={toEvent(next)}
      showHost={false}
      // Each date of a repeating meeting is its own event, so Add would only add the first.
      canAdd={rhythm.length === 0 && dates.length === 1}
      note={welcome(next)}
      when={
        <>
          <Rhythm rhythm={rhythm} />
          {rhythm.length > 0 && <p>Next: {rhythm.length > 1 ? when(next) : day(next)}</p>}
          {dates.slice(0, DATES_SHOWN).map((date) => (
            <p key={date}>{date}</p>
          ))}
          {dates.length > DATES_SHOWN && <p>and {dates.length - DATES_SHOWN} more</p>}
        </>
      }
    />
  );
}

/** What it did lately, for a club between semesters. */
function Recent({ past }: { past: SavedOccurrence[] }) {
  const meetings = groupMeetings([...past].reverse())
    .map(({ next, rhythm }) => ({
      rhythm,
      last: past.find((event) => event.title === next.title && event.location === next.location)!,
    }))
    .sort((a, b) => b.last.start_datetime.localeCompare(a.last.start_datetime));

  return (
    <ul className="divide-y divide-line">
      {meetings.slice(0, RECENT_SHOWN).map(({ last, rhythm }) => (
        <EventRow
          key={last.id}
          event={toEvent(last)}
          showHost={false}
          canAdd={false}
          when={
            rhythm.length > 0 ? (
              <>
                <Rhythm rhythm={rhythm} />
                <p>Last: {day(last)}</p>
              </>
            ) : (
              when(last)
            )
          }
        />
      ))}
    </ul>
  );
}

/** Clubs whose events carry the same topics, the most alike first. */
function SimilarClubs({ org }: { org: OrgSummary }) {
  const { clubs } = useClubs();
  const similar = (clubs ?? [])
    .filter((club) => club.id !== org.org_id)
    .map((club) => ({
      club,
      shared: club.topics.filter((topic) => org.topics.includes(topic)),
    }))
    .filter(({ shared }) => shared.length > 0)
    .sort((a, b) => b.shared.length - a.shared.length)
    .slice(0, SIMILAR_SHOWN);

  if (similar.length === 0) return null;
  return (
    <Section title="Similar clubs">
      <ul className="mt-1">
        {similar.map(({ club, shared }) => (
          <li key={club.id}>
            <Link
              href={`/orgs/${club.id}`}
              className="-mx-2 block rounded-lg px-2 py-2 hover:bg-fill max-md:py-2.5"
            >
              <span className="block text-sm font-medium">{club.name}</span>
              <span className="block text-[13px] text-muted">{shared.join(", ")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Loading() {
  return (
    <div aria-busy className="space-y-3 pt-8">
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-9 w-32" />
    </div>
  );
}

export default function OrgPage() {
  const { id } = useParams<{ id: string }>();
  const { data: org, error, retry } = useResource(getOrgSummary, id);
  const orgColor = useOrgColors().get(Number(id));
  const router = useRouter();
  const isCourse = org?.type === "COURSE";

  useEffect(() => {
    if (isCourse) router.replace(coursePath(org.name));
  }, [isCourse, org, router]);

  if (error === "missing") notFound();
  if (!org || isCourse) {
    return (
      <DetailPage>
        {error ? <LoadError onRetry={retry}>Could not load this club.</LoadError> : <Loading />}
      </DetailPage>
    );
  }

  const nextStart = org.upcoming.find((event) => new Date(event.start_datetime) > new Date());
  const meetings = groupMeetings(org.upcoming);
  const regular = meetings.filter((meeting) => meeting.rhythm.length > 0);
  const oneOff = meetings.filter((meeting) => meeting.rhythm.length === 0);
  const isClub = org.type === "CLUB";

  return (
    <DetailPage preview={org.upcoming} date={nextStart?.start_datetime}>
      <Link
        href="/explore?view=clubs"
        className="-ml-1 inline-flex items-center gap-1 rounded text-[13px] text-muted hover:text-ink max-md:py-3"
      >
        <FiChevronLeft size={16} aria-hidden />
        Clubs
      </Link>
      <h1 className="mt-2 break-words text-xl font-medium leading-snug">
        {orgColor && (
          <span
            aria-hidden
            className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
            style={{ backgroundColor: orgColor }}
          />
        )}
        {org.name}
      </h1>
      {org.topics.length > 0 && <p className="mt-1 text-sm text-muted">{org.topics.join(", ")}</p>}
      {org.description && <p className="mt-3 whitespace-pre-line text-sm">{org.description}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <ScheduleButton orgId={org.org_id} />
        {isClub && (
          <a
            href={`https://tartanconnect.cmu.edu/club_signup?view=all&search=${encodeURIComponent(org.name)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass()}
          >
            Join
          </a>
        )}
      </div>

      {regular.length > 0 && (
        <Section title="Meets">
          <ul className="divide-y divide-line">
            {regular.map((meeting) => (
              <UpcomingRow key={meeting.next.id} meeting={meeting} />
            ))}
          </ul>
        </Section>
      )}
      {oneOff.length > 0 && (
        <Section title="Coming up">
          <ul className="divide-y divide-line">
            {oneOff.map((meeting) => (
              <UpcomingRow key={meeting.next.id} meeting={meeting} />
            ))}
          </ul>
        </Section>
      )}
      {meetings.length === 0 && (
        <Section title="Coming up">
          <p className="mt-2 text-sm text-muted">Nothing scheduled yet</p>
        </Section>
      )}
      {org.past.length > 0 && (
        <Section title="Recent">
          <Recent past={org.past} />
        </Section>
      )}
      <SimilarClubs org={org} />
    </DetailPage>
  );
}
