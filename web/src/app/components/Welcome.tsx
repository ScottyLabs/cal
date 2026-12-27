"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signInUrl } from "~/context/AuthContext";
import { useSharedLink } from "../hooks/useSharedLink";
import CampusPosters from "./CampusPosters";
import LoginError, { useReturnTo } from "./LoginError";
import SignedOutNav, { BrowseLinks } from "./SignedOutNav";
import { buttonClass } from "./ui/Button";
import { quietLink, textLink } from "./ui/links";

/** What people see before they sign in: what the app is, and what is on this week. */
export default function Welcome() {
  const returnTo = useReturnTo(usePathname());
  useSharedLink();

  return (
    <div>
      <div className="z-10 bg-canvas lg:sticky lg:top-0">
        <SignedOutNav />
      </div>
      <main className="mx-auto max-w-[1480px] px-[18px] pb-10 md:px-5 lg:grid lg:pb-0 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
        <section className="flex flex-col pb-10 pt-8 md:pt-14 lg:sticky lg:top-[54px] lg:h-[calc(100dvh-54px)] lg:self-start lg:pb-5 lg:pt-[13vh]">
          <h1 className="num text-balance text-[clamp(56px,16vw,104px)] leading-[0.9] tracking-tighter lg:text-[clamp(72px,7.6vw,124px)]">
            Everything happening at CMU
          </h1>
          <p className="mt-5 max-w-[34ch] text-17 leading-6 text-muted">
            Your classes, clubs and campus events, all in one calendar.
          </p>
          <a
            href={signInUrl(returnTo)}
            className={`${buttonClass({ variant: "primary", size: "lg" })} mt-7 self-start max-md:self-stretch`}
          >
            Sign in with CMU
          </a>
          <p className="mt-6 flex gap-6 md:hidden">
            <BrowseLinks className="py-1 font-semibold" />
          </p>
          <LoginError className="mt-3" />
          <p className="mt-auto hidden pt-10 text-faint lg:block">
            Made by{" "}
            <a href="https://scottylabs.org" className={textLink}>
              ScottyLabs
            </a>
            <Link href="/privacy" className={`${quietLink} ml-4`}>
              Privacy
            </Link>
          </p>
        </section>
        <CampusPosters />
      </main>
    </div>
  );
}
