import { useEffect } from "react";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useOpen } from "../../hooks/useOpen";
import { AT_TIMES, useData } from "../../data/useData";
import { statusOf } from "../../utils/api/api";
import { getCalendars } from "../../utils/api/linkedCalendars";
import { getOrgSummary, getPeople, shortName } from "../../utils/api/organizations";
import type { AdminInOrg, CalendarSourceType, OrgSummary } from "../../utils/types";
import { reloadManaged } from "../frame/Account";
import { LoadError, Skeleton } from "../ui/States";
import AboutClub from "./AboutClub";
import Calendars from "./Calendars";
import DeleteClub from "./DeleteClub";
import { isSyncing } from "./links";
import Logo from "./Logo";
import People from "./People";
import Requests from "./Requests";

type Managed = { host: OrgSummary; people: AdminInOrg[]; links: CalendarSourceType[] };

export type ManageProps = Managed & {
  /** Whether they can change the page and its people, and not only host. */
  canManage: boolean;
  /** Whether they can edit what is in this category. */
  canEdit: (categoryId: number) => boolean;
  /** Reads everything again, also what is on the page beside it. */
  onChange: () => void;
};

const isImporting = (data?: Managed | null) => data?.links.some(isSyncing) ?? false;
/** Often while the events of a calendar are on their way. */
const WHILE_IMPORTING = {
  ...AT_TIMES,
  every: (data: unknown) => (isImporting(data as Managed) ? 5000 : Infinity),
};

/** Null for someone who does not run it. */
async function load(id: number): Promise<Managed | null> {
  try {
    const [host, people, links] = await Promise.all([
      getOrgSummary(String(id)),
      getPeople(id),
      getCalendars(id),
    ]);
    return { host, people, links };
  } catch (error) {
    if (statusOf(error) === 403) return null;
    throw error;
  }
}

/** Beside the page of a course or club: what its people can change. */
export default function ManagePanel({ id }: { id: number }) {
  const { dbUser } = useAuth();
  const { refresh } = useCalendar();
  const { reloadSchedule } = useSchedule();
  const { close } = useOpen();
  const { data, error, retry } = useData(`manage/${id}`, () => load(id), WHILE_IMPORTING);

  const syncing = isImporting(data);
  useEffect(() => {
    if (!syncing) return;
    // Its events are there then.
    return refresh;
  }, [syncing, refresh]);

  if (error) {
    return (
      <div className="pr-8">
        <LoadError onRetry={retry}>Couldn't load this page.</LoadError>
      </div>
    );
  }
  if (data === undefined || !dbUser) return <Loading />;
  if (data === null) {
    return (
      <p className="pr-8 text-muted">
        You don't have access to this page. Ask one of its admins to add you.
      </p>
    );
  }

  const { host, people } = data;
  const me = people.find((person) => person.user_id === dbUser.id);
  const hasAll = dbUser.is_site_admin || me?.category_id === null;
  const canManage = dbUser.is_site_admin || (hasAll && me?.role === "admin");
  const parts: ManageProps = {
    ...data,
    canManage,
    canEdit: (categoryId) => hasAll || me?.category_id === categoryId,
    onChange: () => {
      refresh();
      // It is in the sidebar and the menu too.
      reloadManaged();
      void reloadSchedule();
    },
  };
  const isClub = host.type !== "COURSE";
  // An import would make it again, without its people and followers.
  const isAddedHere = host.type === "CLUB" && !host.source;
  const canDelete = dbUser.is_site_admin || (canManage && isAddedHere);

  const rest = (
    <>
      <Calendars {...parts} />
      <People {...parts} onLeft={close} />
      {canManage && isClub && <AboutClub {...parts} />}
      {canManage && isClub && <Logo {...parts} />}
      {canDelete && isClub && <DeleteClub {...parts} />}
    </>
  );
  return (
    <>
      <h2 className="title break-words pr-8">Manage {shortName(host.name)}</h2>
      {hasAll ? <Requests hostId={id}>{rest}</Requests> : rest}
    </>
  );
}

function Loading() {
  return (
    <div aria-label="Loading" role="status">
      <Skeleton className="h-7 w-48" />
      {[1, 3, 2].map((rows, part) => (
        <div key={part} className="mt-[26px] space-y-3">
          <Skeleton className="h-4 w-20" />
          {Array.from({ length: rows }, (_, row) => (
            <Skeleton key={row} className="h-6" />
          ))}
        </div>
      ))}
    </div>
  );
}
