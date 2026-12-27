import { useEffect, useState } from "react";
import { useToday } from "./useNow";
import { useRemembered } from "./useRemembered";

/** A long list that is the same for everyone. The last answer shows while a new one loads, also when another day begins. `load` must be the same function on every render. */
export function useDirectory<T>(name: string, load: () => Promise<T>) {
  const [data, setData] = useRemembered<T | null>(name, null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const today = useToday();

  useEffect(() => {
    let current = true;
    load()
      .then((answer) => current && setData(answer))
      .catch((err) => {
        console.error("Failed to load", name, err);
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [name, load, attempt, today, setData]);

  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  return { data, failed: failed && !data, retry };
}
