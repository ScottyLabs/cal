import { useEffect, useRef } from "react";

/** What lies over the page, the last one on top. */
const over: (() => void)[] = [];
/** A link or another dialog can follow when one closes, and both have a use for its place in the history. */
const SETTLED = 300;
let isPassing = false;
let isListening = false;

/** The place in the history that is only there for Back to close something. */
const isSpare = () => !!(window.history.state as { over?: true } | null)?.over;

function pass() {
  isPassing = true;
  window.history.back();
}

function settle() {
  if (isPassing) return;
  if (over.length > 0 && !isSpare()) {
    window.history.pushState({ ...(window.history.state as object | null), over: true }, "");
  } else if (over.length === 0 && isSpare()) pass();
}

function onBack() {
  if (isPassing) {
    isPassing = false;
    settle();
  } else if (over.length > 0) over.at(-1)!();
  // Back from where a link in it led to.
  else if (isSpare()) pass();
}

/** Back closes what lies over the page, and the page stays. */
export function useBackCloses(isOpen: boolean, onClose: () => void) {
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  });
  useEffect(() => {
    if (!isOpen) return;
    if (!isListening) window.addEventListener("popstate", onBack);
    isListening = true;
    const close = () => latest.current();
    over.push(close);
    settle();
    return () => {
      over.splice(over.indexOf(close), 1);
      setTimeout(settle, SETTLED);
    };
  }, [isOpen]);
}
