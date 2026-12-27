import { useEffect } from "react";

/** Keeps the screen on, where the browser can. It lets go when the page is hidden. */
export function useAwake() {
  useEffect(() => {
    let isGone = false;
    let lock: WakeLockSentinel | undefined;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      lock = await navigator.wakeLock?.request("screen").catch(() => undefined);
      if (isGone) void lock?.release();
    };
    const onChange = () => void ask();
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => {
      isGone = true;
      void lock?.release();
      document.removeEventListener("visibilitychange", onChange);
    };
  }, []);
}
