import { useEffect, useState } from "react";

/** How many pixels at the bottom of the screen the keyboard of a phone covers. The page itself does not get smaller for it. */
export function useKeyboard() {
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      // Zoomed in, all of the page is there, only larger.
      const below = view.scale > 1 ? 0 : window.innerHeight - view.height - view.offsetTop;
      setCovered(Math.max(0, Math.round(below)));
    };
    measure();
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
    };
  }, []);
  return covered;
}
