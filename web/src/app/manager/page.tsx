"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PhoneAccount } from "@components/frame/Account";
import { buttonClass } from "@components/ui/Button";
import Icon from "@components/ui/Icon";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import { useAuth } from "~/context/AuthContext";
import { useIsMobile } from "../hooks/useIsMobile";
import { getMyOrganizations, getOrgSummary } from "../utils/api/organizations";
import type { Org } from "../utils/types";
import ClubList from "./ClubList";
import ClubManager, { ClubSkeleton } from "./ClubManager";
import FeedbackList from "./FeedbackList";
import Requests from "./Requests";

export default function ManagerPage() {
  const router = useRouter();
  const orgParam = useSearchParams().get("org");
  const { dbUser } = useAuth();
  const isMobile = useIsMobile();
  const [clubs, setClubs] = useState<Org[]>();
  const [visited, setVisited] = useState<Org>();
  const [failed, setFailed] = useState(false);
  const [approvals, setApprovals] = useState(0);

  const load = useCallback(async () => {
    if (!dbUser) return;
    setFailed(false);
    try {
      const orgs = await getMyOrganizations();
      if (orgs.length > 0 || dbUser.is_site_admin) setClubs(orgs);
      else router.replace("/");
    } catch (error) {
      console.error("Failed to load what the person runs:", error);
      setFailed(true);
    }
  }, [router, dbUser]);

  useEffect(() => {
    void load();
  }, [load]);

  // A page that a site admin does not run is not among theirs.
  const visit = !!orgParam && !!dbUser?.is_site_admin && clubs?.every(({ id }) => id !== +orgParam);
  useEffect(() => {
    if (!visit) return;
    getOrgSummary(orgParam)
      .then(({ org_id, name, type, logo }) =>
        setVisited({ id: org_id, name, type: type as Org["type"], logo }),
      )
      .catch((error) => {
        console.error("Failed to load the page of", orgParam, error);
        setFailed(true);
      });
  }, [visit, orgParam]);

  if (failed) {
    return (
      <Page>
        <LoadError onRetry={() => void load()}>Couldn't load your pages.</LoadError>
      </Page>
    );
  }
  if (!clubs || (visit && visited?.id !== +orgParam)) {
    return (
      <Page>
        <Skeleton className="h-7 w-56" />
        <ClubSkeleton />
      </Page>
    );
  }

  const isOnly = clubs.length === 1;
  const club = orgParam
    ? [...clubs, ...(visited ? [visited] : [])].find((org) => org.id === Number(orgParam))
    : isOnly || !isMobile
      ? clubs[0]
      : undefined;
  const hasList = clubs.length > 0 && !(isOnly && club);
  // A phone has the list first, then one of them.
  const isDetail = isMobile && hasList && orgParam !== null;

  return (
    <Page isDetail={isDetail}>
      {!isDetail && (
        <Requests
          onApproved={() => {
            setApprovals(approvals + 1);
            void load();
          }}
        />
      )}
      {!isDetail && dbUser?.is_site_admin && <FeedbackList />}
      <div className={hasList ? "md:grid md:grid-cols-[220px_minmax(0,1fr)] md:gap-11" : ""}>
        {hasList && !isDetail && <ClubList clubs={clubs} selectedId={club?.id} />}
        {(!hasList || !isMobile || isDetail) && (
          <div className="min-w-0 max-w-3xl">
            {club ? (
              <ClubManager
                // Someone approved is one of its people now.
                key={`${club.id} ${approvals}`}
                org={club}
                onGone={() => {
                  if (clubs.length > 1) setClubs(clubs.filter((other) => other !== club));
                  router.replace(clubs.length > 1 ? "/manager" : "/");
                }}
              />
            ) : clubs.length > 0 ? (
              <p className="text-muted">
                You don't have access to this page. Ask one of its admins to add you.
              </p>
            ) : (
              <Empty
                action={
                  <Link href="/clubs" className={buttonClass({ variant: "primary" })}>
                    Find your club
                  </Link>
                }
              >
                You don't manage any clubs or courses yet.
              </Empty>
            )}
          </div>
        )}
      </div>
    </Page>
  );
}

function Page({ isDetail = false, children }: { isDetail?: boolean; children: ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-10 flex h-[60px] items-center border-b border-line bg-surface px-[22px] max-md:h-14 max-md:pl-[18px] max-md:pr-2">
        {isDetail ? (
          <Link
            href="/manager"
            className="-ml-1 mr-auto flex h-10 items-center gap-1.5 font-semibold"
          >
            <Icon name="left" /> Manage
          </Link>
        ) : (
          <h1 className="title mr-auto">Manage</h1>
        )}
        <PhoneAccount />
      </header>
      <div className="px-[22px] pb-10 pt-6 max-md:px-[18px] max-md:pt-5">{children}</div>
    </>
  );
}
