"use client";

import { useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { useHostColor } from "../hooks/useOrgColors";
import { shortName } from "../utils/api/organizations";
import { hostStyle } from "../utils/orgColors";
import Button from "./ui/Button";
import Icon from "./ui/Icon";

type Props = {
  orgId: number;
  name: string;
  /** The main action of its page or panel, as wide as its box. */ primary?: boolean;
};

/** Follows a course or club, or stops. */
export default function FollowButton({ orgId, name, primary = false }: Props) {
  const { followed, loading, failed, follow, unfollow } = useSchedule();
  const color = useHostColor()(orgId);
  const [saving, setSaving] = useState(false);
  const isFollowed = followed.has(orgId);

  const toggle = async () => {
    setSaving(true);
    await (isFollowed ? unfollow(orgId) : follow(orgId));
    setSaving(false);
  };

  const [follows, followable] = primary
    ? (["host", "primary"] as const)
    : (["quiet", "neutral"] as const);

  return (
    <Button
      variant={isFollowed ? follows : followable}
      size={primary ? "lg" : "md"}
      className={primary ? "w-full" : ""}
      style={hostStyle(color)}
      disabled={loading || failed || saving}
      aria-pressed={isFollowed}
      aria-label={`${isFollowed ? "Following" : "Follow"} ${shortName(name)}`}
      onClick={() => void toggle()}
    >
      {primary && isFollowed && <Icon name="check" />}
      {isFollowed ? "Following" : "Follow"}
    </Button>
  );
}
