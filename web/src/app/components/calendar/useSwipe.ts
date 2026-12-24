import { type TouchEvent, useRef } from "react";

const DISTANCE = 48;

/** Calls `move` when a finger goes sideways: 1 is what comes next. */
export function useSwipe(move: (direction: 1 | -1) => void) {
  const from = useRef({ x: 0, y: 0 });
  return {
    onTouchStart: ({ touches }: TouchEvent) => {
      from.current = { x: touches[0]!.clientX, y: touches[0]!.clientY };
    },
    onTouchEnd: ({ changedTouches }: TouchEvent) => {
      const x = changedTouches[0]!.clientX - from.current.x;
      const y = changedTouches[0]!.clientY - from.current.y;
      if (Math.abs(x) < DISTANCE || Math.abs(x) < 2 * Math.abs(y)) return;
      move(x < 0 ? 1 : -1);
    },
  };
}
