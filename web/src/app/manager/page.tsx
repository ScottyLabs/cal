"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PhoneAccount } from "@components/frame/Account";
import Requests from "@components/manage/Requests";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useResource } from "../hooks/useResource";
import { getClaims } from "../utils/api/claims";
import { getHostRequests } from "../utils/api/events";
import { getFeedback } from "../utils/api/feedback";
import { getMyOrganizations } from "../utils/api/organizations";
import { managePath } from "../utils/open";
import FeedbackList from "./FeedbackList";

/** Where someone meant to go who has the address from before each page was managed in its place: to who asks to manage one, or the first that they run. */
async function findPage() {
  const [hosts, [claim]] = await Promise.all([getMyOrganizations(), getClaims()]);
  const host = hosts.find(({ id }) => id === claim?.org_id) ?? hosts[0];
  return host ? managePath(host) : "/";
}

function ToTheirPage() {
  const router = useRouter();
  const { data: path, error, retry } = useResource(findPage, "");
  useEffect(() => {
    if (path) router.replace(path);
  }, [path, router]);
  return error ? (
    <LoadError onRetry={retry}>Couldn't load your pages.</LoadError>
  ) : (
    <Skeleton className="h-7 w-56" />
  );
}

async function isNothing() {
  const lists = await Promise.all([getClaims(), getHostRequests(), getFeedback()]);
  return lists.every(({ length }) => length === 0);
}

function Review() {
  const { version } = useCalendar();
  const { data: isDone } = useResource(isNothing, "", version);
  return (
    <>
      <Requests />
      <FeedbackList />
      {isDone && (
        <div className="pt-3">
          <Empty>Nothing to review</Empty>
        </div>
      )}
    </>
  );
}

/** What only site admins have. */
export default function ManagerPage() {
  const { dbUser } = useAuth();
  return (
    <>
      <header className="sticky top-0 z-10 flex h-[60px] items-center border-b border-line bg-surface px-[22px] max-md:h-14 max-md:pl-[18px] max-md:pr-2">
        <h1 className="title mr-auto">
          {dbUser?.is_site_admin ? "Requests and feedback" : "Manage"}
        </h1>
        <PhoneAccount />
      </header>
      <div className="max-w-3xl px-[22px] pb-10 max-md:px-[18px]">
        {dbUser?.is_site_admin ? (
          <Review />
        ) : (
          dbUser && (
            <div className="pt-6">
              <ToTheirPage />
            </div>
          )
        )}
      </div>
    </>
  );
}
