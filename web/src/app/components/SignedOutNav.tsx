"use client";

import Link from "next/link";
import { useTheme } from "next-themes";
import { FiMoon, FiSun } from "react-icons/fi";
import Button from "./ui/Button";

export default function SignedOutNav() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <nav className="flex h-16 flex-shrink-0 items-center justify-between border-b border-line px-4 md:px-10">
      <Link href="/" className="flex items-center gap-2 text-lg font-medium">
        <img src="/newLogo.png" alt="" className="h-8 w-8 object-contain" />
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
