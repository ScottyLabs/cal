"use client";

import { useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useHostColor } from "../hooks/useHostColor";
import { shortName } from "../utils/api/organizations";
import { hostStyle } from "../utils/orgColors";
import Button from "./ui/Button";
import Icon from "./ui/Icon";

type Props = {
  orgId: number;
  name: string;
  /** The main action of its page or panel, as wide as its box. */
  primary?: boolean;
};

/** Follows a course or club, or stops. In a list it is only a word. */
export default function FollowButton({ orgId, name, primary = false }: Props) {
  const { followed, loading, failed, follow, unfollow } = useSchedule();
  const { isSignedIn } = useAuth();
  const color = useHostColor()(orgId);
  const [saving, setSaving] = useState(false);
  const isFollowed = followed.has(orgId);
  const label = isFollowed ? "Following" : "Follow";

  const toggle = async () => {
    setSaving(true);
    await (isFollowed ? unfollow(orgId) : follow(orgId));
    setSaving(false);
  };

  const props = {
    disabled: loading || failed,
    // Not `disabled`, which would take the keyboard away from it.
    "aria-disabled": saving,
    "aria-pressed": isFollowed,
    "aria-label": `${label} ${shortName(name)}`,
    onClick: () => void (saving || toggle()),
  };
  if (primary) {
    return (
      <Button
        variant={isFollowed ? "host" : "primary"}
        size="lg"
        className="w-full"
        style={hostStyle(color)}
        {...props}
      >
        {isFollowed && <Icon name="check" />}
        {isSignedIn ? label : "Sign in to follow"}
      </Button>
    );
  }
  return (
    <button
      type="button"
      className="tap rounded text-13 font-semibold text-faint hover:text-ink disabled:opacity-50 aria-disabled:opacity-50 aria-pressed:text-ink"
      {...props}
    >
      {label}
    </button>
  );
}
