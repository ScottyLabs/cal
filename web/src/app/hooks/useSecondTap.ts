import { useEffect } from "react";

/** In milliseconds: as long as people take between two taps. */
const SOON = 400;
/** In pixels, because a finger does not land on the same one. */
const NEAR = 30;

/** While a dialog is open. Once a tap closed it, the second one of a double tap goes nowhere, and not to what was below. */
export function useSecondTap(isOpen: boolean) {
  useEffect(() => {
    if (!isOpen) return;
    let last: MouseEvent | undefined;
    const remember = (e: MouseEvent) => {
      last = e;
    };
    window.addEventListener("click", remember, true);
    return () => {
      window.removeEventListener("click", remember, true);
      // The keyboard clicks nowhere.
      if (!last?.detail) return;
      const { clientX: x, clientY: y } = last;
      const stop = (e: MouseEvent) => {
        if (Math.hypot(e.clientX - x, e.clientY - y) > NEAR) return;
        e.preventDefault();
        e.stopPropagation();
      };
      window.addEventListener("click", stop, true);
      setTimeout(() => window.removeEventListener("click", stop, true), SOON);
    };
  }, [isOpen]);
}
