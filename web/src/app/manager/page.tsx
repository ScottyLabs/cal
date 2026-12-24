"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FiChevronLeft } from "react-icons/fi";
import TwoColumnLayout from "@components/TwoColumnLayout";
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
      console.error("Failed to load the clubs you manage:", error);
      setFailed(true);
    }
  }, [router]);

  useEffect(() => {
    if (isSignedIn) void load();
  }, [isSignedIn, load]);

  if (failed) {
    return (
      <div className="px-4 py-5 md:px-6">
        <LoadError onRetry={() => void load()}>Your clubs could not be loaded.</LoadError>
      </div>
    );
  }
  if (!clubs) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-5 md:px-6">
        <Skeleton className="mb-6 h-7 w-56" />
        <ClubSkeleton />
      </div>
    );
  }

  const requests = (
    <Requests
      onApproved={() => {
        setApprovals(approvals + 1);
        void load();
      }}
    />
  );
  const isOnly = clubs.length === 1;
  const club = orgParam
    ? clubs.find((org) => org.id === Number(orgParam))
    : isOnly || !isMobile
      ? clubs[0]
      : undefined;

  const content = club ? (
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
    <p className="px-4 py-5 text-sm text-muted md:px-6">
      {clubs.length > 0
        ? "You do not manage this club. Ask one of its admins to add you."
        : "You do not manage any clubs."}
    </p>
  );

  if (clubs.length === 0 || (isOnly && club)) {
    return (
      <div className="md:h-full md:overflow-y-auto">
        {requests}
        {/* Not a scroller of its own below the requests. */}
        <div>{content}</div>
      </div>
    );
  }
  const list = (
    <>
      {requests}
      <ClubList clubs={clubs} selectedId={club?.id} />
    </>
  );
  if (!isMobile) return <TwoColumnLayout leftContent={list} rightContent={content} />;
  if (!orgParam) return list;
  return (
    <>
      <Link
        href="/manager"
        className="flex min-h-11 items-center gap-1 px-3 pt-2 text-sm text-muted"
      >
        <FiChevronLeft size={16} /> All clubs
      </Link>
      {content}
    </>
  );
}
