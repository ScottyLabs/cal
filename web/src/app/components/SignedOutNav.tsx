"use client";

import Link from "next/link";
import { signInUrl } from "~/context/AuthContext";
import ThemeButton from "./frame/ThemeButton";
import { buttonClass } from "./ui/Button";

/** The top of what people see before they sign in. `returnTo` adds the button for it, and is where that leads back to. */
export default function SignedOutNav({ returnTo }: { returnTo?: string }) {
  return (
    <nav
      aria-label="Main"
      className="flex h-[54px] flex-shrink-0 items-center gap-2 pl-[18px] pr-2 md:pl-5 md:pr-3"
    >
      <Link href="/" className="flex h-10 items-center gap-[9px] rounded-[7px]">
        <img src="/logo.svg" alt="" className="h-[21px] w-[21px]" />
        <span className="text-[15px] font-bold tracking-[-0.01em] [font-stretch:92%]">CMU Cal</span>
      </Link>
      <ThemeButton />
      {returnTo && (
        <a href={signInUrl(returnTo)} className={buttonClass({ variant: "primary" })}>
          Sign in
        </a>
      )}
    </nav>
  );
}
