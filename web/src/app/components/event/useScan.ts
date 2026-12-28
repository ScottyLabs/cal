import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { changed } from "../../data/store";
import { statusOf } from "../../utils/api/api";
import { scanDoor } from "../../utils/api/events";
import { inTab } from "../../utils/kept";
import type { EventPage } from "../../utils/types";

type Result = "here" | "spot" | "full" | "expired" | "closed" | "failed";
const REFUSALS: Record<number, Result> = { 409: "closed", 410: "expired" };

function takeFromAddress() {
  const url = new URL(window.location.href);
  url.searchParams.delete("door");
  window.history.replaceState(null, "", url);
}

type Shown = { id: number; key?: string; day?: string };
type Found = { from: string; result: Result; at?: string; isAgain?: boolean };

/** Checks in someone who opened the page with the code at the door, also before the page is there, because the code is soon too old. `day`: the one in the code. `door`: the key to sign in or up with, for someone who is not on the list. Keys are only in the tab, also while they sign in, so that a link they send to someone else has none. */
export function useScan({ id, key, day = "" }: Shown, page?: EventPage) {
  const { isSignedIn } = useAuth();
  const inAddress = useSearchParams().get("door");
  const [door, setDoor] = useState<string | null>(null);
  const [found, setFound] = useState<Found>();
  const you = page?.you;
  const hereAt = you?.here;
  const isAsked = !!door && !!day && (!page || (page.guest_list && !you?.hosting && !hereAt));
  const isKnown = !!door && found?.from === door;
  const result = found?.result;
  // They signed up after the key was too old for that.
  const isLate = result === "spot" && !!you?.going && !you.waiting && !hereAt && !found?.isAgain;
  const slot = `door/${id}/${day}`;

  useEffect(() => {
    if (inAddress) {
      inTab.set(slot, inAddress);
      takeFromAddress();
    }
    setDoor(inAddress ?? inTab.get(slot));
  }, [inAddress, slot]);

  useEffect(() => {
    if (!hereAt) return;
    inTab.remove(slot);
    setDoor(null);
  }, [hereAt, slot]);

  useEffect(() => {
    if (!isAsked || (isKnown && !isLate)) return;
    let isCurrent = true;
    scanDoor({ id, key }, { day, door }).then(
      (answer) => {
        if (!isCurrent) return;
        const spot = answer.is_full ? "full" : "spot";
        const from = answer.door ?? door;
        if (answer.door) inTab.set(slot, answer.door);
        setDoor(from);
        setFound({
          from,
          result: answer.here ? "here" : spot,
          at: answer.here ?? undefined,
          isAgain: isLate,
        });
        if (answer.here) void changed("event/", "guests/");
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
  }, [isAsked, isKnown, isLate, id, key, day, door, slot]);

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
    door: canJoin ? door : undefined,
    retry: () => setFound(undefined),
  };
}
