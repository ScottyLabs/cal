"use client";

import { type ReactNode, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import DetailPage from "@components/DetailPage";
import LocationLink from "@components/LocationLink";
import ScheduleButton from "@components/ScheduleButton";
import { type SavedOccurrence, useEventState } from "~/context/EventStateContext";
import { useResource } from "../../hooks/useResource";
import type { EventType } from "../../types/EventType";
import { coursePath, getOrgSummary } from "../../utils/api/organizations";
import { formatTimeRange } from "../../utils/dateService";
import { groupMeetings } from "../../utils/meetings";

const DATES_SHOWN = 3;

function MeetingItem({ event, children }: { event: SavedOccurrence; children: ReactNode }) {
  const { openDetails } = useEventState();
  return (
    <li className="py-3 text-sm text-gray-500 dark:text-gray-400">
      <button
        type="button"
        onClick={(e) => {
          const anchorRect = e.currentTarget.getBoundingClientRect();
          const details = { ...event, id: event.event_id } as unknown as EventType;
          openDetails(event.event_id, details, { x: 0, y: 0, anchorRect });
        }}
        className="text-left text-base text-gray-900 hover:underline dark:text-gray-100"
      >
        {event.title}
      </button>
      {children}
      {event.location && (
        <p className="break-words">
          <LocationLink location={event.location} />
        </p>
      )}
    </li>
  );
}

const day = (event: SavedOccurrence) =>
  formatTimeRange(event.start_datetime, event.start_datetime, event.event_timezone, true);

const when = (event: SavedOccurrence) =>
  formatTimeRange(event.start_datetime, event.end_datetime, event.event_timezone, event.is_all_day);

export default function OrgPage() {
  const { id } = useParams<{ id: string }>();
  const { data: org, error } = useResource(getOrgSummary, id);
  const router = useRouter();
  const isCourse = org?.type === "COURSE";

  useEffect(() => {
    if (isCourse) router.replace(coursePath(org.name));
  }, [isCourse, org, router]);

  if (!org || isCourse) {
    return (
      <DetailPage>
        {error && (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {error === "missing"
              ? "Organization not found"
              : "Could not load this organization. Please try again."}
          </p>
        )}
      </DetailPage>
    );
  }

  const nextStart = org.upcoming.find((event) => new Date(event.start_datetime) > new Date());
  const pastTitles = org.past.map((event) => event.title);
  const lastOfEach = org.past.filter((event, i) => pastTitles.indexOf(event.title) === i);

  return (
    <DetailPage preview={org.upcoming} date={nextStart?.start_datetime}>
      <p className="text-sm text-gray-400">ORG</p>
      <h1 className="mb-3 text-xl text-gray-900 dark:text-gray-100">{org.name}</h1>
      {org.description && (
        <p className="mb-3 whitespace-pre-line text-sm text-gray-700 dark:text-gray-300">
          {org.description}
        </p>
      )}
      <ScheduleButton orgId={org.org_id} />

      <h2 className="mt-6 text-sm text-gray-600 dark:text-gray-400">
        {org.upcoming.length > 0 ? "Upcoming" : "Nothing scheduled yet"}
      </h2>
      <ul className="divide-y divide-gray-200 dark:divide-gray-700">
        {groupMeetings(org.upcoming).map(({ next, rhythm, dates }) => (
          <MeetingItem key={next.id} event={next}>
            {rhythm.map(({ days, hours }) => (
              <p key={days + hours}>
                {days}
                {hours && (
                  <>
                    , <span className="whitespace-nowrap">{hours}</span>
                  </>
                )}
              </p>
            ))}
            {rhythm.length > 0 && <p>Next {rhythm.length > 1 ? when(next) : day(next)}</p>}
            {dates.slice(0, DATES_SHOWN).map((date) => (
              <p key={date}>{date}</p>
            ))}
            {dates.length > DATES_SHOWN && <p>and {dates.length - DATES_SHOWN} more</p>}
          </MeetingItem>
        ))}
      </ul>
      {lastOfEach.length > 0 && (
        <>
          <h2 className="mt-6 text-sm text-gray-600 dark:text-gray-400">Recent</h2>
          <ul className="divide-y divide-gray-200 dark:divide-gray-700">
            {lastOfEach.slice(0, 5).map((event) => (
              <MeetingItem key={event.id} event={event}>
                <p>{when(event)}</p>
              </MeetingItem>
            ))}
          </ul>
        </>
      )}
    </DetailPage>
  );
}
