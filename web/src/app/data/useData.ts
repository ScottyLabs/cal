import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  hold,
  isWaiting,
  keysUnder,
  type Problem,
  read,
  retry,
  type Source,
  versionOf,
  watch,
} from "./store";

const MINUTE = 60_000;
/** For what changes without the person: a class can be canceled at noon. */
export const LIVE = { fresh: MINUTE, every: 5 * MINUTE, isPlain: true };
/** For everything else. */
export const AT_TIMES = { fresh: MINUTE };
/** For what is mostly the same as before. */
export const STEADY = { fresh: MINUTE, isPlain: true };
/** For long lists that are the same for everyone. */
export const LIST = { fresh: 10 * MINUTE };
/** For what is asked anew each time that it opens, and then stays as it is. */
export const BRIEF = { fresh: Infinity, isBrief: true };

const onServer = () => "";
const NONE = () => () => undefined;

/** What is at these keys, each once it is there. `source` must be the same on every render. */
export function useKeys<T>(keys: string[], source: Source) {
  const all = keys.join("\n");
  const [list, subscribe] = useMemo(() => {
    const own = all ? all.split("\n") : [];
    return [
      own,
      own.length > 0 ? (notify: () => void) => hold(own, source, notify) : NONE,
    ] as const;
  }, [all, source]);
  const version = useSyncExternalStore(subscribe, () => versionOf(list), onServer);
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the version says when it is another
  const entries = useMemo(() => list.map((key) => read(key)), [list, version]);
  const again = useCallback(() => void retry(list), [list]);
  return {
    data: entries.map((entry) => entry?.data as T | undefined),
    problem: entries.find((entry) => entry?.problem)?.problem,
    failingSince: entries.find((entry) => entry?.failingSince)?.failingSince,
    version,
    retry: again,
  };
}

/** All that is there at keys that begin like this, as one list. */
export function useUnder<T extends unknown[]>(prefix: string) {
  const version = useSyncExternalStore(watch, () => versionOf(keysUnder(prefix)), onServer);
  return useMemo(
    () => keysUnder(prefix).flatMap((key) => (read(key)?.data ?? []) as T),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the version says when it is another
    [prefix, version],
  ) as T[number][];
}

const isNot = () => false;
const A_MOMENT = 1000;

/** Someone has waited for a moment for something that is not there yet. */
export function useIsSlow() {
  const isOnItsWay = useSyncExternalStore(watch, isWaiting, isNot);
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (!isOnItsWay) return;
    const timer = setTimeout(() => setIsSlow(true), A_MOMENT);
    return () => {
      clearTimeout(timer);
      setIsSlow(false);
    };
  }, [isOnItsWay]);
  return isSlow;
}

type Resource<T> = {
  data?: T;
  error?: Problem;
  retry: () => void;
  /** When it began, in milliseconds, for data that is only true for a while. */
  failingSince?: number;
};

/** What is at `key`: at once if it is known, or else once it is there. Without a key nothing is asked. The same key always means the same `load`, but how often it is asked for can change. */
export function useData<T>(
  key: string,
  load: () => Promise<T>,
  options: Omit<Source, "load" | "runs"> = AT_TIMES,
): Resource<T> {
  const source = useMemo(
    (): Source => ({ ...options, load: async () => [await load()] }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above
    [key, options.every],
  );
  const { data, problem, retry: again, failingSince } = useKeys<T>(key ? [key] : [], source);
  return { data: data[0], error: problem, retry: again, failingSince };
}
