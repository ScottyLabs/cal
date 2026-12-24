"use client";

import { useState } from "react";
import { useUser } from "~/context/UserContext";
import Button from "./ui/Button";

/** Adds an org or course to the current schedule, or removes it. */
export default function ScheduleButton({
  orgId,
  compactFor,
}: {
  orgId: number;
  /** The org's name, where the button is one of a list: it is smaller and only screen readers need the name. */
  compactFor?: string;
}) {
  const { courses, clubs, loading, failed, currentScheduleId, addOrg, removeOrg } = useUser();
  const [busy, setBusy] = useState(false);

  const compact = (verb: string) =>
    compactFor
      ? ({ size: "sm", className: "max-md:h-11", "aria-label": `${verb} ${compactFor}` } as const)
      : {};

  // Deleting the last schedule leaves -1.
  if (!loading && !failed && (currentScheduleId ?? -1) === -1) {
    return (
      <Button
        variant={compactFor ? "neutral" : "primary"}
        {...compact("Add")}
        onClick={() => window.dispatchEvent(new Event("createSchedule"))}
      >
        {compactFor ? "Add" : "Create schedule"}
      </Button>
    );
  }

  const added = [...courses, ...clubs].some((org) => org.org_id === orgId);

  const toggle = async () => {
    setBusy(true);
    await (added ? removeOrg(orgId) : addOrg(orgId));
    setBusy(false);
  };

  return (
    <div className={`flex items-center gap-3 ${loading || failed ? "invisible" : ""}`}>
      <Button
        variant={added || compactFor ? "neutral" : "primary"}
        {...compact(added ? "Remove" : "Add")}
        onClick={toggle}
        disabled={busy}
      >
        {added ? "Remove" : compactFor ? "Add" : "Add to schedule"}
      </Button>
      {added && !compactFor && <p className="text-sm text-muted">In your schedule</p>}
    </div>
  );
}
