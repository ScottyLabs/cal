import { useEffect, useState } from "react";
import { statusOf } from "../utils/api/api";

type Loaded<T> = { data?: T; error?: "missing" | "failed" };
type Resource<T> = Loaded<T> & { retry: () => void };

/** What `load` returns for `id`, empty while loading. `load` must be the same function on every render. */
export function useResource<T>(load: (id: string) => Promise<T>, id: string): Resource<T> {
  const [result, setResult] = useState<Loaded<T> & { id: string }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    load(id)
      .then((data) => current && setResult({ id, data }))
      .catch((err: unknown) => {
        if (!current) return;
        const missing = statusOf(err) === 404;
        if (!missing) console.error("Failed to load", id, err);
        setResult({ id, error: missing ? "missing" : "failed" });
      });
    return () => {
      current = false;
    };
  }, [load, id, attempt]);

  const retry = () => {
    setResult(undefined);
    setAttempt((n) => n + 1);
  };
  return { ...(result?.id === id && result), retry };
}
