import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ModalEventForm from "@components/ModalEventForm";
import Button, { buttonClass } from "@components/ui/Button";
import Field, { inputClass } from "@components/ui/Field";
import { LoadError, Skeleton } from "@components/ui/States";
import { useAuth } from "~/context/AuthContext";
import { useEventState } from "~/context/EventStateContext";
import {
  coursePath,
  deleteOrganization,
  getAdminsInOrg,
  getCalendarSources,
  getOrganizationData,
} from "../utils/api/organizations";
import type { AdminInOrg, CalendarSourceType, Org, Organization } from "../utils/types";
import CategoriesSection from "./CategoriesSection";
import { countEvents } from "./events";
import EventsSection from "./EventsSection";
import { isSyncing } from "./links";
import LinksSection from "./LinksSection";
import { count, FormModal, list } from "./parts";
import PeopleSection from "./PeopleSection";

const SYNC_POLL_MS = 5000;

type ClubData = Pick<Organization, "events" | "categories"> & {
  people: AdminInOrg[];
  links: CalendarSourceType[];
};

export type SectionProps = {
  org: Org;
  data: ClubData;
  /** Whether the signed-in person's role covers this category. */
  canEdit: (categoryId: number | null) => boolean;
  reload: () => Promise<void>;
};

async function loadClub(orgId: number): Promise<ClubData> {
  const [{ events, categories }, people, { calendar_sources }] = await Promise.all([
    getOrganizationData(orgId),
    getAdminsInOrg(orgId),
    getCalendarSources(orgId),
  ]);
  return { events, categories, people, links: calendar_sources };
}

/** One club: what students see of it, and who can change that. `onGone` runs when the person no longer manages it. */
export default function ClubManager({ org, onGone }: { org: Org; onGone: () => void }) {
  const { dbUser } = useAuth();
  const { dialog: globalDialog, openUploadLink } = useEventState();
  const [data, setData] = useState<ClubData>();
  const [failed, setFailed] = useState(false);
  const [dialog, setDialog] = useState<"event" | "delete" | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await loadClub(org.id));
      setFailed(false);
    } catch (err) {
      console.error("Failed to load club", org.id, err);
      setFailed(true);
    }
  }, [org.id]);

  useEffect(() => void reload(), [reload]);

  const syncing = data?.links.some(isSyncing) ?? false;
  useEffect(() => {
    if (!syncing) return;
    const timer = setInterval(() => void reload(), SYNC_POLL_MS);
    return () => clearInterval(timer);
  }, [syncing, reload]);

  // These dialogs belong to the whole app and do not say when they saved.
  const changing = globalDialog?.view === "update" || globalDialog?.view === "uploadLink";
  const wasChanging = useRef(false);
  useEffect(() => {
    if (wasChanging.current && !changing) void reload();
    wasChanging.current = changing;
  }, [changing, reload]);

  const header = (
    <div className="flex items-start justify-between gap-4 pb-5">
      <h1 className="min-w-0 break-words pt-1 text-xl max-md:pt-2 font-medium">{org.name}</h1>
      <Link
        href={org.type === "COURSE" ? coursePath(org.name) : `/clubs/${org.id}`}
        className={`${buttonClass({ size: "sm" })} max-md:h-11`}
      >
        View page
      </Link>
    </div>
  );
  const loadError = (
    <LoadError onRetry={() => void reload()}>
      {data ? "The latest changes could not be loaded." : "This club could not be loaded."}
    </LoadError>
  );

  if (!data || !dbUser) {
    return (
      <Frame>
        {header}
        {failed ? loadError : <ClubSkeleton />}
      </Frame>
    );
  }

  const me = data.people.find((person) => person.user_id === dbUser.id);
  const canManage = me?.role === "admin" && me.category_id === null;
  const canEdit = (categoryId: number | null) =>
    me !== undefined && (me.category_id === null || me.category_id === categoryId);
  const categories = data.categories.filter((category) => canEdit(category.id));
  const canAdd = categories.length > 0;
  const sectionProps = { org, data, canEdit, reload };

  const uploadCategories = categories.map((category) => ({
    ...category,
    org_id: String(org.id),
    organization_name: org.name,
    created_at: null,
  }));
  const linkCalendar = () => openUploadLink(uploadCategories[0]!);
  return (
    <Frame>
      {header}
      {failed && loadError}
      <EventsSection
        {...sectionProps}
        actions={canAdd ? { add: () => setDialog("event"), link: linkCalendar } : null}
      />
      <LinksSection {...sectionProps} onAdd={canAdd ? linkCalendar : null} />
      <PeopleSection {...sectionProps} canManage={canManage} onLeft={onGone} />
      {canManage && <CategoriesSection {...sectionProps} />}
      {canManage && (
        <div className="mt-16 border-t border-line pt-5">
          <Button className="max-md:h-11" onClick={() => setDialog("delete")}>
            Delete club
          </Button>
        </div>
      )}

      {dialog === "event" && (
        <ModalEventForm
          onClose={() => {
            setDialog(null);
            void reload();
          }}
          selectedCategory={uploadCategories[0]!}
          categories={uploadCategories}
        />
      )}
      {dialog === "delete" && (
        <DeleteClub
          org={org}
          contents={list([
            count(countEvents(data.events, data.links), "event"),
            ...(data.links.length > 0 ? [count(data.links.length, "calendar link")] : []),
            `the access of ${count(data.people.length, "person", "people")}`,
          ])}
          onDeleted={onGone}
          onClose={() => setDialog(null)}
        />
      )}
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:h-full md:overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-5 md:px-6">{children}</div>
    </div>
  );
}

export function ClubSkeleton() {
  return (
    <div aria-label="Loading" role="status">
      {[4, 2, 3].map((rows, section) => (
        <div key={section} className="border-t border-line py-5">
          <Skeleton className="my-2.5 h-4 w-20" />
          {Array.from({ length: rows }, (_, row) => (
            <div key={row} className="space-y-2 py-3">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3.5 w-64" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function DeleteClub({
  org,
  contents,
  onDeleted,
  onClose,
}: {
  org: Org;
  contents: string;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  return (
    <FormModal
      title={`Delete ${org.name}?`}
      submit="Delete club"
      danger
      disabled={typed.trim() !== org.name}
      onFail="The club could not be deleted. Try again."
      onClose={onClose}
      onSubmit={async () => {
        await deleteOrganization(org.id);
        onDeleted();
      }}
    >
      <p>
        This deletes its page with {contents}. It disappears from the schedule of every student who
        follows it. This cannot be undone.
      </p>
      <Field label={`Type ${org.name} to confirm`}>
        {(control) => (
          <input
            {...control}
            autoFocus
            autoComplete="off"
            className={inputClass}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        )}
      </Field>
    </FormModal>
  );
}
