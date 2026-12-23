"use client";

import { useState } from "react";
import { useUser } from "~/context/UserContext";
import { addOrgToSchedule, removeOrgFromSchedule } from "../utils/api/organizations";

const PRIMARY =
  "rounded-lg bg-blue-500 px-3 py-1.5 text-sm text-white hover:bg-blue-600 disabled:opacity-50";

/** Adds an org or course to the current schedule, or removes it. */
export default function ScheduleButton({ orgId }: { orgId: number }) {
  const {
    courses,
    clubs,
    loading,
    currentScheduleId,
    addOrganization,
    removeOrganization,
    setVisibleCategories,
  } = useUser();
  const [busy, setBusy] = useState(false);

  // Deleting the last schedule leaves -1.
  const scheduleId = Number(currentScheduleId ?? -1);
  if (!loading && scheduleId === -1) {
    return (
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("createSchedule"))}
        className={PRIMARY}
      >
        Create schedule
      </button>
    );
  }

  const added = [...courses, ...clubs].some((org) => org.org_id === orgId);

  const toggle = async () => {
    setBusy(true);
    try {
      if (added) {
        await removeOrgFromSchedule(scheduleId, orgId);
        removeOrganization(orgId);
      } else {
        await addOrgToSchedule(scheduleId, orgId);
        const org = await addOrganization(orgId);
        const categoryIds = org?.categories.map((category) => category.id) ?? [];
        setVisibleCategories((visible) => new Set([...visible, ...categoryIds]));
      }
    } catch {
      alert(`Failed to ${added ? "remove from" : "add to"} schedule. Please try again.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`flex items-center gap-3 ${loading ? "invisible" : ""}`}>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        className={
          added
            ? "rounded-lg bg-gray-100 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-200 disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
            : PRIMARY
        }
      >
        {added ? "Remove" : "Add to schedule"}
      </button>
      {added && <p className="text-sm text-gray-500 dark:text-gray-400">In your schedule</p>}
    </div>
  );
}
