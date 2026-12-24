"use client";

import Link from "next/link";
import { useTheme } from "next-themes";
import { FiMoon, FiSun } from "react-icons/fi";
import { signInUrl } from "~/context/AuthContext";
import Button, { buttonClass } from "./ui/Button";

/** The top of what people see before they sign in. `returnTo` adds the button for it, and is where that leads back to. */
export default function SignedOutNav({ returnTo }: { returnTo?: string }) {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <nav
      aria-label="Main"
      className="flex h-[54px] flex-shrink-0 items-center gap-1.5 pl-[18px] pr-2 md:pl-5 md:pr-3"
    >
      <Link href="/" className="mr-auto flex h-11 items-center gap-2 rounded-[7px]">
        <img src="/logo.svg" alt="" className="h-[21px] w-[21px]" />
        <span className="text-[15px] font-bold tracking-tight">CMU Cal</span>
      </Link>
      <Button
        variant="quiet"
        size="icon"
        aria-label="Toggle dark mode"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      >
        {/* The server does not know the theme, but the class on the page does. */}
        <FiMoon aria-hidden size={16} className="dark:hidden" />
        <FiSun aria-hidden size={16} className="hidden dark:block" />
      </Button>
      {returnTo && (
        <a href={signInUrl(returnTo)} className={buttonClass({ variant: "primary" })}>
          Sign in
        </a>
      )}
    </nav>
  );
}
