import { useEffect, useState } from "react";

type Loaded<T> = { data?: T; error?: "missing" | "failed" };

/** What `load` returns for `id`, empty while loading. `load` must be the same function on every render. */
export function useResource<T>(load: (id: string) => Promise<T>, id: string): Loaded<T> {
  const [result, setResult] = useState<Loaded<T> & { id: string }>();

  useEffect(() => {
    let current = true;
    load(id)
      .then((data) => current && setResult({ id, data }))
      .catch((err: Error) => {
        if (!current) return;
        const missing = err.message.startsWith("404");
        if (!missing) console.error("Failed to load", id, err);
        setResult({ id, error: missing ? "missing" : "failed" });
      });
    return () => {
      current = false;
    };
  }, [load, id]);

  return result?.id === id ? result : {};
}
