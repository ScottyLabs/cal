"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { fetchUpdates, seeUpdates, type Updates } from "~/app/utils/api/updates";
import { useCalendar } from "./CalendarContext";

type UpdatesContextType = {
  /** Not there until they are loaded, or could not be. The day waits for that, so that nothing moves once it is drawn. */
  updates?: Updates["updates"];
  see: (ids: number[]) => void;
};

const UpdatesContext = createContext<UpdatesContextType>({ see: () => undefined });

/** Coming back after so long is opening the app again. */
const AWAY = 10 * 60_000;

/** What changed for the person since they last opened the app. What they see of it stays until the next time. */
export function UpdatesProvider({ children }: { children: ReactNode }) {
  const { version, refresh } = useCalendar();
  const [loaded, setLoaded] = useState<Updates>();
  // When this visit began, on the clock of the API.
  const since = useRef<string>(undefined);
  const seen = useRef(new Set<number>());

  // Again after every change that the person makes, because it can be an answer.
  useEffect(() => {
    let isCurrent = true;
    const load = async () => {
      try {
        const answer = await fetchUpdates(since.current);
        if (!isCurrent) return;
        since.current ??= answer.at;
        // One that changed since is not what they saw.
        seen.current = new Set();
        setLoaded(answer);
      } catch (error) {
        console.error("Failed to load what changed", error);
        if (isCurrent) setLoaded((before) => before ?? { at: "", updates: [] });
      }
    };
    void load();
    return () => {
      isCurrent = false;
    };
  }, [version]);

  useEffect(() => {
    let left = Date.now();
    const onChange = () => {
      if (document.visibilityState === "hidden") {
        left = Date.now();
      } else if (Date.now() - left > AWAY) {
        since.current = undefined;
        refresh();
      }
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [refresh]);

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
    <UpdatesContext.Provider value={{ updates: loaded?.updates, see }}>
      {children}
    </UpdatesContext.Provider>
  );
}

export const useUpdates = () => useContext(UpdatesContext);
