"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef } from "react";
import { fetchUpdates, seeUpdates, type Updates } from "~/app/utils/api/updates";
import { LIVE, useData } from "~/app/data/useData";
import { useAuth } from "./AuthContext";

type UpdatesContextType = {
  /** Not there until they are loaded, or could not be. The day waits for that, so that nothing moves once it is drawn. */
  updates?: Updates["updates"];
  see: (ids: number[]) => void;
  /** Only for site admins. */
  waiting?: number;
};

const NONE: Updates["updates"] = [];

const UpdatesContext = createContext<UpdatesContextType>({ see: () => undefined });

/** What changed for the person. */
export function UpdatesProvider({ children }: { children: ReactNode }) {
  const { isSignedIn } = useAuth();
  const { data: loaded, error } = useData(isSignedIn ? "updates" : "", fetchUpdates, LIVE);
  const seen = useRef(new Set<number>());

  // One that changed since is not what they saw.
  useEffect(() => {
    seen.current = new Set();
  }, [loaded]);

  const at = loaded?.at;
  const see = useCallback(
    (ids: number[]) => {
      const fresh = ids.filter((id) => !seen.current.has(id));
      if (!at || fresh.length === 0) return;
      for (const id of fresh) seen.current.add(id);
      seeUpdates(fresh, at).catch((error: unknown) => {
        // They are there again the next time.
        console.error("Failed to save what was seen", error);
      });
    },
    [at],
  );

  return (
    <UpdatesContext.Provider
      value={{ updates: loaded?.updates ?? (error && NONE), see, waiting: loaded?.waiting }}
    >
      {children}
    </UpdatesContext.Provider>
  );
}

export const useUpdates = () => useContext(UpdatesContext);
