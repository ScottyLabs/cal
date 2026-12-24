"use client";

import { useEffect } from "react";
import { notFound, useParams, useRouter } from "next/navigation";
import EventRow from "@components/EventRow";
import FollowButton from "@components/FollowButton";
import { DetailPane, ListSection } from "@components/Pane";
import { LoadError, Skeleton } from "@components/ui/States";
import { useLens, useSessions } from "~/context/CalendarContext";
import { useResource } from "../../../hooks/useResource";
import { coursePath, getOrgSummary } from "../../../utils/api/organizations";
import { formatBlockHours, formatDay } from "../../../utils/calendarUtils";
import { addDays, dayKey } from "../../../utils/days";
import { endOf, keyOf, startOf } from "../../../utils/session";
import type { OrgSummary } from "../../../utils/types";

function Club({ org }: { org: OrgSummary }) {
  useLens({ host: org.org_id });
  const today = new Date();
  const { sessions } = useSessions(dayKey(today), dayKey(addDays(today, 28)));
  const upcoming = sessions.filter(
    (session) => session.host_id === org.org_id && endOf(session) > today,
  );
  return (
    <>
      <h1 className="mb-3 break-words text-xl font-medium leading-snug">{org.name}</h1>
      <FollowButton orgId={org.org_id} name={org.name} primary />
      {org.description && <p className="mt-4 whitespace-pre-line text-sm">{org.description}</p>}
      <ListSection title="Coming up">
        {upcoming.map((session) => (
          <EventRow
            key={keyOf(session)}
            session={session}
            label={formatDay(startOf(session)).replace(/^\w+, /, "")}
          >
            {formatBlockHours(startOf(session), endOf(session))}
          </EventRow>
        ))}
        {upcoming.length === 0 && (
          <li className="text-[13px] text-muted">Nothing in the next four weeks</li>
        )}
      </ListSection>
    </>
  );
}

export default function ClubPage() {
  const { id } = useParams<{ id: string }>();
  const { data: org, error, retry } = useResource(getOrgSummary, id);
  const router = useRouter();
  const isCourse = org?.type === "COURSE";

  useEffect(() => {
    if (isCourse) router.replace(coursePath(org.name));
  }, [isCourse, org, router]);

  if (error === "missing") notFound();
  return (
    <DetailPane back="Clubs">
      {org && !isCourse && <Club org={org} />}
      {error && <LoadError onRetry={retry}>Could not load this club.</LoadError>}
      {!org && !error && <Skeleton className="h-6 w-2/3" />}
    </DetailPane>
  );
}
