import { useEffect } from "react";
import { useTheme } from "next-themes";

/** Colors what a phone's browser shows above the page like the top of the page, also when the theme here is not that of the phone. */
export function useBrowserColor(name: "surface" | "canvas") {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    // The class of the theme is set after this.
    const frame = requestAnimationFrame(() => {
      const color = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
      for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
        meta.setAttribute("content", `rgb(${color.replaceAll(" ", ", ")})`);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [name, resolvedTheme]);
}
