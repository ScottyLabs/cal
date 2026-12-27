import { useAuth } from "~/context/AuthContext";
import { changed, read } from "../../data/store";
import { useData } from "../../data/useData";
import { statusOf } from "../../utils/api/api";
import { fetchPlan, type Plan, type PlanAbout } from "../../utils/api/plans";

const OFTEN = { fresh: 5000, every: 10_000 };

/** `about` for anyone, and the `plan` once someone is signed in. While the page is in view, it asks for new answers. */
export function usePlan(token: string) {
  const { isSignedIn } = useAuth();
  const key = `plan/${token}/${isSignedIn ? "" : "out"}`;
  const { data, error } = useData<Plan | PlanAbout | null>(
    key,
    async () => {
      const last = read(key)?.data as Plan | PlanAbout | undefined;
      try {
        // Nothing when there is nothing new.
        const known = last && "version" in last ? last.version : undefined;
        return (await fetchPlan(token, known)) ?? last ?? null;
      } catch (reason) {
        // Someone deleted it while it was open.
        if (last && statusOf(reason) === 404) return null;
        throw reason;
      }
    },
    // Someone who is not signed in sees no answers.
    isSignedIn ? OFTEN : { fresh: OFTEN.fresh },
  );
  return {
    about: data ?? undefined,
    plan: data && "people" in data ? data : undefined,
    error: data === null ? "missing" : error,
    reload: async () => void (await changed(`plan/${token}`, "me/plans")),
  };
}
