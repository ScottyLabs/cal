"use client";

import { useTheme } from "next-themes";
import Icon from "../ui/Icon";

/** Turns light into dark and back. What the device has too goes on following the device. */
export default function ThemeButton() {
  const { resolvedTheme, systemTheme, setTheme } = useTheme();
  const other = resolvedTheme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      aria-label="Light or dark"
      onClick={() => setTheme(other === systemTheme ? "system" : other)}
      className="ml-auto rounded-[7px] p-[5px] text-faint hover:text-ink"
    >
      <Icon name="moon" />
    </button>
  );
}
