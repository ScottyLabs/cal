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
  const isAsked = !!door && !!page?.guest_list && !isHosting && !page.you?.here;
  // The address gets the other key a moment later.
  const isKnown = !!door && (found?.from === door || found?.door === door);
  const { event_id: id, key } = session;

  useEffect(() => {
    if (!isAsked || isKnown) return;
    let isCurrent = true;
    scanDoor({ id, key }, { day, door }).then(
      (answer) => {
        if (!isCurrent) return;
        const at = answer.here ?? undefined;
        const spot = answer.is_full ? "full" : "spot";
        setFound({ from: door, door: answer.door, result: at ? "here" : spot, at });
        keepInAddress(answer.here ? undefined : answer.door);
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
  const isHere = result === "here" || !!page?.you?.here;
  // Whoever was checked in on this visit, also by signing up with the code.
  const arrivedAt = found && (found.at ?? page?.you?.here);
  const canJoin = isAsked && isKnown && (result === "spot" || result === "full");
  return {
    isAsking: isAsked && !isKnown,
    isHere,
    arrivedAt,
    day,
    result: isAsked && (isSignedIn || !canJoin) ? result : undefined,
    door: canJoin ? found.door : undefined,
    retry: () => setFound(undefined),
  };
}
