"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PhoneAccount } from "@components/frame/Account";
import Icon from "@components/ui/Icon";
import { LoadError, Skeleton } from "@components/ui/States";
import { useAuth } from "~/context/AuthContext";
import { useIsMobile } from "../hooks/useIsMobile";
import { getAllOrganizations } from "../utils/api/organizations";
import { getUserRole } from "../utils/api/users";
import type { Org } from "../utils/types";
import ClubList from "./ClubList";
import ClubManager, { ClubSkeleton } from "./ClubManager";
import Requests from "./Requests";

export default function ManagerPage() {
  const router = useRouter();
  const orgParam = useSearchParams().get("org");
  const { isSignedIn } = useAuth();
  const isMobile = useIsMobile();
  const [clubs, setClubs] = useState<Org[]>();
  const [failed, setFailed] = useState(false);
  const [approvals, setApprovals] = useState(0);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const { is_manager, is_admin, is_site_admin, roles } = await getUserRole();
      if (!is_manager && !is_admin && !is_site_admin) {
        router.replace("/");
        return;
      }
      const managed = new Set(roles.map((role) => role.org_id));
      const orgs = await getAllOrganizations();
      setClubs(
        orgs.filter((org) => managed.has(org.id)).sort((a, b) => a.name.localeCompare(b.name)),
      );
    } catch (error) {
      console.error("Failed to load what the person runs:", error);
      setFailed(true);
    }
  }, [router]);

  useEffect(() => {
    if (isSignedIn) void load();
  }, [isSignedIn, load]);

  if (failed) {
    return (
      <Page>
        <LoadError onRetry={() => void load()}>What you run could not be loaded.</LoadError>
      </Page>
    );
  }
  if (!clubs) {
    return (
      <Page>
        <Skeleton className="h-7 w-56" />
        <ClubSkeleton />
      </Page>
    );
  }

  const isOnly = clubs.length === 1;
  const club = orgParam
    ? clubs.find((org) => org.id === Number(orgParam))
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
            ) : (
              <p className="text-muted">
                {clubs.length > 0
                  ? "You do not run this one. Ask one of its admins to add you."
                  : "You do not run a club or course."}
              </p>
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
          <h1 className="title mr-auto max-md:text-[26px]">Manage</h1>
        )}
        <PhoneAccount />
      </header>
      <div className="px-[22px] pb-10 pt-6 max-md:px-[18px] max-md:pt-5">{children}</div>
    </>
  );
}
