"use client";

import Link from "next/link";
import { useTheme } from "next-themes";
import { FiMoon, FiSun } from "react-icons/fi";
import Button from "./ui/Button";

export default function SignedOutNav() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <nav
      aria-label="Main"
      className="flex h-14 flex-shrink-0 items-center justify-between border-b border-line pl-4 pr-1 md:px-6"
    >
      <Link href="/" className="flex items-center gap-2 rounded-lg font-medium">
        <img src="/newLogo.png" alt="" className="h-7 w-7 object-contain" />
        CMUCal
      </Link>
      <Button
        variant="quiet"
        size="icon"
        aria-label="Toggle dark mode"
        className="max-md:h-11 max-md:w-11"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      >
        {/* The server does not know the theme, but the class on the page does. */}
        <FiMoon size={18} className="dark:hidden" />
        <FiSun size={18} className="hidden dark:block" />
      </Button>
    </nav>
  );
}
