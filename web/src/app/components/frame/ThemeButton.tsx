"use client";

import { useTheme } from "next-themes";
import Icon from "../ui/Icon";

/** For someone who is not signed in and has no menu. Turns light into dark and back. What the device has too goes on following the device. */
export default function ThemeButton() {
  const { resolvedTheme, systemTheme, setTheme } = useTheme();
  const other = resolvedTheme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      aria-label="Toggle dark mode"
      onClick={() => setTheme(other === systemTheme ? "system" : other)}
      className="ml-auto rounded-control p-[5px] text-faint hover:text-ink"
    >
      <Icon name="moon" />
    </button>
  );
}
