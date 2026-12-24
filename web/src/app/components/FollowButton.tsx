"use client";

import { useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { shortName } from "../utils/api/organizations";
import Button from "./ui/Button";

type Props = { orgId: number; name: string; /** The main action of the page. */ primary?: boolean };

/** Follows a course or club, or stops. */
export default function FollowButton({ orgId, name, primary = false }: Props) {
  const { followed, currentScheduleId, loading, failed, follow, unfollow } = useSchedule();
  const [saving, setSaving] = useState(false);
  const isFollowed = followed.has(orgId);

  const toggle = async () => {
    // Someone who deleted their last schedule needs a new one first.
    if (!currentScheduleId) return window.dispatchEvent(new Event("createSchedule"));
    setSaving(true);
    await (isFollowed ? unfollow(orgId) : follow(orgId));
    setSaving(false);
  };

  const [follows, followable] = primary
    ? (["outline", "primary"] as const)
    : (["quiet", "neutral"] as const);

  return (
    <Button
      variant={isFollowed ? follows : followable}
      className="max-md:h-11"
      disabled={loading || failed || saving}
      aria-pressed={isFollowed}
      aria-label={`${isFollowed ? "Following" : "Follow"} ${shortName(name)}`}
      onClick={() => void toggle()}
    >
      {isFollowed ? "Following" : "Follow"}
    </Button>
  );
}
