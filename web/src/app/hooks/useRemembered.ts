import { type UIEvent, useCallback, useEffect, useState } from "react";

export const memory = new Map<string, unknown>();

/** State that outlives the page, so coming back to it finds it as it was. A reload clears it. */
export function useRemembered<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => (memory.has(key) ? (memory.get(key) as T) : initial));
  useEffect(() => {
    memory.set(key, value);
  }, [key, value]);
  return [value, setValue] as const;
}

/** Props for a scrolling element that comes back at the same place. */
export function useRememberedScroll(key: string) {
  const ref = useCallback(
    (element: HTMLElement | null) => {
      if (element) element.scrollTop = Number(memory.get(key) ?? 0);
    },
    [key],
  );
  const onScroll = (event: UIEvent<HTMLElement>) => memory.set(key, event.currentTarget.scrollTop);
  return { ref, onScroll };
}
