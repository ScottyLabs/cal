import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { changed } from "../../data/store";
import { statusOf } from "../../utils/api/api";
import { scanDoor } from "../../utils/api/events";
import { inTab } from "../../utils/kept";
import type { EventData } from "./useEvent";

type Result = "here" | "spot" | "full" | "expired" | "closed" | "failed";
const REFUSALS: Record<number, Result> = { 409: "closed", 410: "expired" };

function takeFromAddress() {
  const url = new URL(window.location.href);
  url.searchParams.delete("door");
  window.history.replaceState(null, "", url);
}

/** Checks in someone who opened the page with the code at the door. `day`: the one in the code. `door`: the key to sign in or up with, for someone who is not on the list. Keys are only in the tab, also while they sign in, so that a link they send to someone else has none. */
export function useScan({ session, page, isHosting }: EventData) {
  const { isSignedIn } = useAuth();
  const params = useSearchParams();
  const inAddress = params.get("door");
  const day = params.get("day") ?? session.day;
  const [door, setDoor] = useState<string | null>(null);
  const [found, setFound] = useState<{
    from: string;
    result: Result;
    at?: string;
    door?: string | null;
  }>();
  const hereAt = page?.you?.here;
  const isAsked = !!door && !!page?.guest_list && !isHosting && !hereAt;
  const isKnown = !!door && found?.from === door;
  const { event_id: id, key } = session;
  const slot = `door/${id}/${day}`;

  useEffect(() => {
    if (inAddress) {
      inTab.set(slot, inAddress);
      takeFromAddress();
    }
    const kept = inAddress ?? inTab.get(slot);
    if (kept) setDoor(kept);
  }, [inAddress, slot]);

  useEffect(() => {
    if (!hereAt) return;
    inTab.remove(slot);
    setDoor(null);
  }, [hereAt, slot]);

  useEffect(() => {
    if (!isAsked || isKnown) return;
    let isCurrent = true;
    scanDoor({ id, key }, { day, door }).then(
      (answer) => {
        if (!isCurrent) return;
        const at = answer.here ?? undefined;
        const spot = answer.is_full ? "full" : "spot";
        setFound({ from: door, door: answer.door, result: at ? "here" : spot, at });
        if (answer.door) inTab.set(slot, answer.door);
        if (at) void changed("event/", "guests/");
      },
      (error: unknown) => {
        console.error("Failed to check in", error);
        if (!isCurrent) return;
        const result = REFUSALS[statusOf(error) ?? 0] ?? "failed";
        // It is only said once.
        if (result !== "failed") inTab.remove(slot);
        setFound({ from: door, result });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [isAsked, isKnown, id, key, day, door, slot]);

  const result = found?.result;
  // Once the page says it, only that counts, because a host can take it back.
  const since = hereAt ?? (isAsked ? found?.at : undefined);
  const canJoin = isAsked && isKnown && (result === "spot" || result === "full");
  return {
    isAsking: isAsked && !isKnown,
    isHere: !!since,
    /** Of whoever was checked in on this visit, also by signing up with the code. */
    arrivedAt: found && since,
    day,
    result: isAsked && (isSignedIn || !canJoin) ? result : undefined,
    door: (canJoin && found.door) || undefined,
    retry: () => setFound(undefined),
  };
}
