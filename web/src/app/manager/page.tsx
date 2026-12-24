"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FiChevronLeft } from "react-icons/fi";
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
    <Page>
      {!isDetail && (
        <Requests
          onApproved={() => {
            setApprovals(approvals + 1);
            void load();
          }}
        />
      )}
      {isDetail && (
        <Link href="/manager" className="-ml-1 -mt-2 mb-2 flex h-11 items-center gap-1 text-muted">
          <FiChevronLeft aria-hidden size={16} /> All
        </Link>
      )}
      <div className={hasList ? "md:grid md:grid-cols-[220px_minmax(0,1fr)] md:gap-12" : ""}>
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

function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-5xl px-[18px] pb-12 pt-4 md:px-10 md:pt-8">{children}</div>;
}
