import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { statusOf } from "../../utils/api/api";
import { fetchPlan, type Plan, type PlanAbout } from "../../utils/api/plans";

const SECONDS_BETWEEN = 4;

/** `about` for anyone, and the `plan` once someone is signed in. While the page is in view, it asks for new answers. */
export function usePlan(token: string) {
  const { isSignedIn } = useAuth();
  // The first time they are here, their schedule is made first.
  const { courses, loading: isWaiting } = useSchedule();
  const { version: saves } = useCalendar();
  const [found, setFound] = useState<Plan | PlanAbout>();
  const [error, setError] = useState<"missing" | "failed">();
  const last = useRef(0);
  const plan = found && "people" in found ? found : undefined;
  const version = plan?.version;

  const load = useCallback(
    async (known?: string) => {
      const mine = ++last.current;
      try {
        const next = await fetchPlan(token, known);
        // An answer from before the last change would take that back.
        if (mine !== last.current) return;
        setError(undefined);
        if (next) setFound(next);
      } catch (reason) {
        if (mine !== last.current) return;
        const isMissing = statusOf(reason) === 404;
        if (!isMissing) console.error("Failed to load the plan", reason);
        // Without a connection, what is there stays.
        if (isMissing || !known) setError(isMissing ? "missing" : "failed");
      }
    },
    [token],
  );

  // Their own classes are in it, so another section is another answer.
  useEffect(() => {
    if (!isWaiting) void load();
  }, [load, isWaiting, isSignedIn, courses, saves]);

  useEffect(() => {
    if (!version) return;
    const ask = () => document.visibilityState === "visible" && void load(version);
    const timer = setInterval(ask, SECONDS_BETWEEN * 1000);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [load, version]);

  return { about: found, plan, error, reload: load };
}
