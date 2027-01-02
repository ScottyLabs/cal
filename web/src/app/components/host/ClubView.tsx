"use client";

import { type CSSProperties, useEffect } from "react";
import { notFound, useRouter } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useCalendar, useOpenHost } from "~/context/CalendarContext";
import { useHostColor } from "../../hooks/useHostColor";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useOpen } from "../../hooks/useOpen";
import { useData } from "../../data/useData";
import { coursePath, getOrgSummary, shortName } from "../../utils/api/organizations";
import { toParam } from "../../utils/open";
import { coverStyle } from "../../utils/orgColors";
import type { OrgSummary } from "../../utils/types";
import FollowButton from "../FollowButton";
import HostStatus from "../HostStatus";
import { Empty, LoadError, Skeleton } from "../ui/States";
import About, { hasAbout } from "./About";
import ClubPage from "./ClubPage";
import ComingUp, { Lately, NoEvents } from "./ComingUp";
import { ClubLogo } from "./HostMark";
import type { Size } from "./HostWeek";
import PageBar from "./PageBar";
import PageLink from "./PageLink";
import Part from "../ui/Part";
import { nextDay } from "./upcoming";

type Props = { id: number; size: Size };

/** Long names get smaller, so that they stay on two or three lines. */
function titleSize({ length }: string) {
  if (length > 26) return "host-title-s";
  return length > 14 ? "host-title-m" : "";
}

/** Letters of its longest word, which would break if it was too large. */
const lettersOf = (name: string) => Math.max(...name.split(/\s|(?<=-)/).map((word) => word.length));

/** The way back, and what its people can change. */
function Bar({ id, org }: { id: number; org?: OrgSummary }) {
  const { dbUser } = useAuth();
  const canManage = org && org.type !== "PERSON" && (org.yours || dbUser?.is_site_admin);
  return (
    <PageBar
      list="Clubs"
      calendar={`/?open=${toParam({ kind: "club", id })}`}
      manages={canManage ? id : undefined}
      name={org?.name ?? "CMU Cal"}
      path={`/clubs/${id}`}
    />
  );
}

function Club({ org, size }: { org: OrgSummary; size: Size }) {
  const { org_id, name, type, logo, yours, followers } = org;
  const { goTo } = useCalendar();
  const isMobile = useIsMobile();
  const isPage = size === "page";
  // Someone who hosts under their own name.
  const isPerson = type === "PERSON";
  const next = org.upcoming[0];
  const style = coverStyle(useHostColor()(org_id));
  useOpenHost(org_id, false);

  // Only on opening: afterwards the calendar stays where the person puts it. Phones have none beside this.
  const isBeside = !isPage && !isMobile;
  useEffect(() => {
    if (next && isBeside) goTo(nextDay(next));
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only on opening
  }, [isBeside]);

  const follow = !(isPerson && yours) && <FollowButton orgId={org_id} name={name} primary />;
  const status = !isPerson && (
    <div className="mt-[26px]">
      <HostStatus host={org} kind={type === "CLUB" ? "club" : "group"} isPage={isPage} />
    </div>
  );

  if (isPage) {
    return (
      <>
        <div className="host-cover-page host-cover" style={style}>
          <Bar id={org_id} org={org} />
          <header className="host-header">
            {!isPerson && (
              <ClubLogo
                id={org_id}
                name={name}
                logo={logo}
                size={name.length > 26 ? 92 : 112}
                isLarge
              />
            )}
            <div className="min-w-0">
              <h1
                className={`host-title ${titleSize(name)}`}
                style={{ "--letters": lettersOf(name) } as CSSProperties}
              >
                {name}
              </h1>
              {!!followers && (
                <p className="mt-2 text-muted">
                  {followers === 1 ? "1 follower" : `${followers} followers`}
                </p>
              )}
            </div>
            {follow && <div className="host-follow">{follow}</div>}
          </header>
        </div>
        <ClubPage org={org} status={status} />
      </>
    );
  }
  return (
    <>
      <header className="host-cover-panel host-cover" style={style}>
        {!isPerson && <ClubLogo id={org_id} name={name} logo={logo} size={64} />}
        <h1 className="num mt-4 text-balance break-words pr-4 text-28 font-extrabold leading-7 tracking-tight first:mt-0">
          {name}
        </h1>
        {follow && <div className="mt-4">{follow}</div>}
      </header>
      <PageLink to={{ kind: "club", id: org_id }}>
        {type === "CLUB" ? "View club page" : "View page"}
      </PageLink>
      {next ? (
        <div className="mt-[26px]">
          <ComingUp org={org} upcoming={org.upcoming}>
            <Lately past={org.past} />
            {hasAbout(org) && (
              <Part title="About">
                <About org={org} />
              </Part>
            )}
            {status}
          </ComingUp>
        </div>
      ) : (
        <div className="mt-[22px]">
          {!isPerson && <About org={org} lead="panel" />}
          <div className="mt-[26px] first:mt-0">
            <NoEvents org={org} />
          </div>
          <Lately past={org.past} />
          {status}
        </div>
      )}
    </>
  );
}

function Loading({ size }: { size: Size }) {
  return size === "page" ? (
    <div aria-busy>
      <div className="host-header">
        <Skeleton className="h-28 w-28 !rounded-logo" />
        <Skeleton className="h-16 w-72 max-w-full" />
      </div>
      <div className="host-columns">
        <Part title="Upcoming events">
          {/* Most have one or two, and with more the first of them is there. */}
          <div className="host-next">
            <div>
              <Skeleton className="aspect-[4/5] [grid-area:poster]" />
              <Skeleton className="h-16 max-w-[300px] self-end [grid-area:when]" />
            </div>
          </div>
        </Part>
      </div>
    </div>
  ) : (
    <div aria-busy>
      <Skeleton className="h-[84px] w-[84px]" />
      <Skeleton className="mt-4 h-7 w-2/3" />
      <Skeleton className="mt-4 h-[42px] max-md:h-12" />
      <Skeleton className="mt-[70px] h-24" />
    </div>
  );
}

/** A club, a campus group, a department, or a person who hosts. */
export default function ClubView({ id, size }: Props) {
  const isPage = size === "page";
  const { data: org, error, retry } = useData(`host/${id}`, () => getOrgSummary(String(id)));
  const { replace } = useOpen();
  const router = useRouter();
  const isCourse = org?.type === "COURSE";

  useEffect(() => {
    if (!isCourse) return;
    if (isPage) router.replace(coursePath(org.name) + window.location.search);
    else replace({ kind: "course", number: shortName(org.name) });
  }, [isCourse, isPage, org, router, replace]);

  if (error === "missing" && isPage) notFound();
  const content = (
    <>
      {org && !isCourse && <Club key={org.org_id} org={org} size={size} />}
      {error === "missing" && <Empty>Club not found</Empty>}
      {error === "failed" && <LoadError onRetry={retry}>Couldn't load this page.</LoadError>}
      {(!org || isCourse) && !error && <Loading size={size} />}
    </>
  );
  if (!isPage) return content;
  return (
    <div className="host-page">
      <div className="host-inner">
        {(!org || isCourse) && <Bar id={id} />}
        {content}
      </div>
    </div>
  );
}
