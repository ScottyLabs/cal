"use client";

import { useCallback, useEffect, useState } from "react";
import { notFound, useParams, useRouter } from "next/navigation";
import FollowButton from "@components/FollowButton";
import { DetailPane } from "@components/Pane";
import { LoadError, Skeleton } from "@components/ui/States";
import { useCalendar, useLens } from "~/context/CalendarContext";
import { useIsMobile } from "../../../hooks/useIsMobile";
import { useOrgColors } from "../../../hooks/useOrgColors";
import { useResource } from "../../../hooks/useResource";
import { coursePath, getOrgSummary } from "../../../utils/api/organizations";
import type { OrgSummary } from "../../../utils/types";
import ComingUp, { nextDay } from "./ComingUp";

const LINK = "text-accent-text underline-offset-2 hover:underline max-md:py-3";

/** What it says about itself, folded after a few lines. */
function Mission({ text }: { text: string }) {
  const [isLong, setIsLong] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const measure = useCallback((element: HTMLElement | null) => {
    if (element) setIsLong(element.scrollHeight > element.clientHeight);
  }, []);

  return (
    <div className="mt-4 text-sm">
      <p
        ref={measure}
        className={`whitespace-pre-line break-words ${isOpen ? "" : "line-clamp-5"}`}
      >
        {/* Folded, an empty line would be one less to read. */}
        {isOpen ? text : text.replace(/\n\s*\n/gu, "\n")}
      </p>
      {isLong && (
        <button
          type="button"
          aria-expanded={isOpen}
          className="rounded text-muted hover:text-ink max-md:py-3"
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? "Less" : "More"}
        </button>
      )}
    </div>
  );
}

function Host({ org }: { org: OrgSummary }) {
  useLens({ host: org.org_id });
  const { goAheadTo } = useCalendar();
  const isMobile = useIsMobile();
  const color = useOrgColors().get(org.org_id);
  const next = org.upcoming[0];
  // Campus groups and departments are not something to join.
  const joinUrl = org.type === "CLUB" && org.join_url;

  // Phones have no calendar beside this page.
  useEffect(() => {
    if (next && !isMobile) goAheadTo(nextDay(next));
  }, [next, isMobile, goAheadTo]);

  return (
    <>
      <h1 className="mb-3 break-words text-xl font-medium leading-snug">
        {color && (
          <span
            aria-hidden
            className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
            style={{ background: color }}
          />
        )}
        {org.name}
      </h1>
      <FollowButton orgId={org.org_id} name={org.name} primary />
      {org.description && <Mission text={org.description} />}
      {org.tags.length > 0 && <p className="mt-2 text-[13px] text-muted">{org.tags.join(", ")}</p>}
      {(org.website || joinUrl) && (
        <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
          {org.website && (
            <a href={org.website} target="_blank" rel="noopener noreferrer" className={LINK}>
              Website
            </a>
          )}
          {joinUrl && (
            <a href={joinUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
              Join on TartanConnect
            </a>
          )}
        </p>
      )}
      <div className="mt-5">
        <ComingUp org={org} />
      </div>
    </>
  );
}

/** The page of a club, a campus group or a department. */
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
      {org && !isCourse && <Host org={org} />}
      {error && <LoadError onRetry={retry}>Could not load this page.</LoadError>}
      {(!org || isCourse) && !error && (
        <div aria-busy>
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="mt-4 h-9 w-24" />
          <Skeleton className="mt-5 h-24 w-full" />
        </div>
      )}
    </DetailPane>
  );
}
