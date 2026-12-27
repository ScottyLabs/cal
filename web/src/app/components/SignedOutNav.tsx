"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signInUrl } from "~/context/AuthContext";
import { PLACES, placeOf } from "./frame/places";
import ThemeButton from "./frame/ThemeButton";
import { buttonClass } from "./ui/Button";

/** To what anyone can look through. */
export function BrowseLinks({ className }: { className: string }) {
  const pathname = usePathname();
  return PLACES.filter(({ href }) => href !== "/").map(({ href, label }) => (
    <Link
      key={href}
      href={href}
      prefetch
      aria-current={placeOf(pathname) === href ? "page" : undefined}
      className={`${className} aria-[current=page]:font-bold`}
    >
      {label}
    </Link>
  ));
}

/** The top of what people see before they sign in. `returnTo` adds the button for it, and is where that leads back to. */
export default function SignedOutNav({ returnTo }: { returnTo?: string }) {
  return (
    <nav
      aria-label="Main"
      className="flex h-[54px] flex-shrink-0 items-center gap-2 pl-[18px] pr-2 md:pl-5 md:pr-3"
    >
      <Link href="/" className="flex h-10 items-center gap-[9px] rounded-control">
        <img src="/logo.svg" alt="" className="h-[21px] w-[21px]" />
        <span className="text-15 font-bold tracking-snug narrow">CMU Cal</span>
      </Link>
      <div className="ml-4 flex max-md:hidden">
        <BrowseLinks className={buttonClass({ variant: "quiet" })} />
      </div>
      <ThemeButton />
      {returnTo && (
        <a href={signInUrl(returnTo)} className={buttonClass({ variant: "primary" })}>
          Sign in
        </a>
      )}
    </nav>
  );
}
