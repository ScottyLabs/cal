"use client";

import { useCallback, useEffect, useState } from "react";
import { notFound, useRouter } from "next/navigation";
import FollowButton from "@components/FollowButton";
import { LoadError, Skeleton } from "@components/ui/States";
import { useCalendar, useOpenHost } from "~/context/CalendarContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useResource } from "../../hooks/useResource";
import { coursePath, getOrgSummary } from "../../utils/api/organizations";
import type { OrgSummary } from "../../utils/types";
import { ClubLogo } from "./HostMark";
import ComingUp, { nextDay } from "./ComingUp";

const LINK = "text-ink underline underline-offset-2 hover:underline max-md:py-3";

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
  useOpenHost(org.org_id);
  const { goTo } = useCalendar();
  const isMobile = useIsMobile();
  const next = org.upcoming[0];
  // Campus groups and departments are not something to join.
  const joinUrl = org.type === "CLUB" && org.join_url;

  // Phones have no calendar beside this page.
  useEffect(() => {
    if (next && !isMobile) goTo(nextDay(next));
  }, [next, isMobile, goTo]);

  return (
    <>
      <ClubLogo id={org.org_id} name={org.name} size={44} />
      <h1 className="title mb-3 mt-3 break-words">{org.name}</h1>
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

type Props = { id: number; size: "panel" | "page" };

/** The page of a club, a campus group or a department. */
export default function ClubView({ id, size }: Props) {
  const { data: org, error, retry } = useResource(getOrgSummary, String(id));
  const router = useRouter();
  const isCourse = org?.type === "COURSE";

  useEffect(() => {
    if (isCourse) router.replace(coursePath(org.name));
  }, [isCourse, org, router]);

  if (error === "missing") notFound();
  return (
    <div className={size === "page" ? "p-6" : ""}>
      {org && !isCourse && <Host org={org} />}
      {error && <LoadError onRetry={retry}>Could not load this page.</LoadError>}
      {(!org || isCourse) && !error && (
        <div aria-busy>
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="mt-4 h-9 w-24" />
          <Skeleton className="mt-5 h-24 w-full" />
        </div>
      )}
    </div>
  );
}
