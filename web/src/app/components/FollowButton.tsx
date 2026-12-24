"use client";

import { useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { shortName } from "../utils/api/organizations";
import Button from "./ui/Button";

type Props = { orgId: number; name: string; /** The main action of the page. */ primary?: boolean };

/** Follows a course or club, or stops. In a list it is only a word. */
export default function FollowButton({ orgId, name, primary = false }: Props) {
  const { followed, loading, failed, follow, unfollow } = useSchedule();
  const [saving, setSaving] = useState(false);
  const isFollowed = followed.has(orgId);
  const label = isFollowed ? "Following" : "Follow";

  const toggle = async () => {
    setSaving(true);
    await (isFollowed ? unfollow(orgId) : follow(orgId));
    setSaving(false);
  };

  const props = {
    disabled: loading || failed || saving,
    "aria-pressed": isFollowed,
    "aria-label": `${label} ${shortName(name)}`,
    onClick: () => void toggle(),
    children: label,
  };
  if (primary) return <Button variant={isFollowed ? "outline" : "primary"} {...props} />;
  return (
    <button
      type="button"
      // The area around the word is part of it, for fingers.
      className="relative rounded text-[12.5px] font-semibold text-faint before:absolute before:-inset-x-2 before:-inset-y-1.5 hover:text-ink disabled:opacity-50 aria-pressed:text-ink max-md:before:-inset-y-3.5"
      {...props}
    />
  );
}
