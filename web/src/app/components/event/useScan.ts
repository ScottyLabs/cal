import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { changed } from "../../data/store";
import { statusOf } from "../../utils/api/api";
import { scanDoor } from "../../utils/api/events";
import type { EventData } from "./useEvent";

type Result = "here" | "spot" | "full" | "expired" | "closed" | "failed";
const REFUSALS: Record<number, Result> = { 409: "closed", 410: "expired" };

/** A page that is loaded again, or that they come back to after signing in, has the key that is good for longer. Once they are here there is none in it. */
function keepInAddress(door?: string) {
  const url = new URL(window.location.href);
  if (door) url.searchParams.set("door", door);
  else url.searchParams.delete("door");
  window.history.replaceState(null, "", url);
}

/** Checks in someone who opened the page with the code at the door. `day`: the one in the code. `door`: the key to sign in or up with, for someone who is not on the list. */
export function useScan({ session, page, isHosting }: EventData) {
  const { isSignedIn } = useAuth();
  const params = useSearchParams();
  const door = params.get("door");
  const day = params.get("day") ?? session.day;
  const [found, setFound] = useState<{ from: string; door: string; result: Result; at?: string }>();
  const hereAt = page?.you?.here;
  const isAsked = !!door && !!page?.guest_list && !isHosting && !hereAt;
  // The address gets the other key a moment later.
  const isKnown = !!door && (found?.from === door || found?.door === door);
  const { event_id: id, key } = session;

  useEffect(() => {
    if (door && hereAt) keepInAddress();
  }, [door, hereAt]);

  useEffect(() => {
    if (!isAsked || isKnown) return;
    let isCurrent = true;
    scanDoor({ id, key }, { day, door }).then(
      (answer) => {
        if (!isCurrent) return;
        const at = answer.here ?? undefined;
        const spot = answer.is_full ? "full" : "spot";
        setFound({ from: door, door: answer.door, result: at ? "here" : spot, at });
        keepInAddress(answer.door);
        if (answer.here) void changed("event/", "guests/");
      },
      (error: unknown) => {
        console.error("Failed to check in", error);
        if (!isCurrent) return;
        setFound({ from: door, door, result: REFUSALS[statusOf(error) ?? 0] ?? "failed" });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [isAsked, isKnown, id, key, day, door]);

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
    door: canJoin ? found.door : undefined,
    retry: () => setFound(undefined),
  };
}
