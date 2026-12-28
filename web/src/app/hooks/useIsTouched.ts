import { useEffect, useState } from "react";

const IDLE = 3000;

/** Whether the mouse was moved, or the screen touched, just now. */
export function useIsTouched() {
  const [isTouched, setIsTouched] = useState(true);
  useEffect(() => {
    let timer = setTimeout(() => setIsTouched(false), IDLE);
    const onMove = () => {
      setIsTouched(true);
      clearTimeout(timer);
      timer = setTimeout(() => setIsTouched(false), IDLE);
    };
    const kinds = ["pointermove", "pointerdown", "keydown"];
    kinds.forEach((kind) => document.addEventListener(kind, onMove));
    return () => {
      clearTimeout(timer);
      kinds.forEach((kind) => document.removeEventListener(kind, onMove));
    };
  }, []);
  return isTouched;
}
