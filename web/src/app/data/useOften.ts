import { useEffect, useState } from "react";
import { outdated } from "./store";

/** Without an answer for so long, what is on the screen is too old. */
const TOO_LONG = 45_000;

/** Asks again for what is at `key`, this many milliseconds after each answer, as long as someone looks at it. Says whether the answers stopped. */
export function useOften(key: string, pause: number) {
  const [isLost, setIsLost] = useState(false);
  useEffect(() => {
    if (!key) return;
    let isGone = false;
    let last = Date.now();
    const askAgain = async () => {
      if (document.visibilityState === "visible") {
        if (await outdated(key)) last = Date.now();
        if (isGone) return;
        setIsLost(Date.now() - last > TOO_LONG);
      }
      timer = setTimeout(() => void askAgain(), pause);
    };
    let timer = setTimeout(() => void askAgain(), pause);
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [key, pause]);
  return isLost;
}
