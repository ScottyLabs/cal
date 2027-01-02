"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import "~/styles/day.css";
import { signInUrl } from "~/context/AuthContext";
import { useSharedLink } from "../hooks/useSharedLink";
import CampusPosters from "./CampusPosters";
import LoginError, { useReturnTo } from "./LoginError";
import Skyline from "./skyline/Skyline";
import SignedOutNav, { BrowseLinks } from "./SignedOutNav";
import { buttonClass } from "./ui/Button";

/** What people see before they sign in: what the app is, and what is on this week. */
export default function Welcome() {
  const returnTo = useReturnTo(usePathname());
  useSharedLink();

  return (
    <div className="md:px-2 md:pb-2">
      <div className="z-10 bg-canvas lg:sticky lg:top-0">
        <SignedOutNav />
      </div>
      <main className="mx-auto max-w-[1680px] lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10">
        <section className="front-poster flex flex-col overflow-hidden px-[18px] pt-9 md:rounded-sheet md:px-8 md:pt-12 lg:sticky lg:top-[54px] lg:h-[calc(100dvh-62px)] lg:self-start lg:pt-[9vh]">
          <h1 className="num text-balance text-[clamp(56px,16vw,104px)] font-extrabold leading-[0.88] tracking-tighter lg:text-[clamp(64px,min(7.4vw,15vh),132px)]">
            Everything happening at CMU
          </h1>
          <p className="mt-5 max-w-[36ch] text-17 font-semibold leading-6">
            Your classes, clubs and every event on campus, in one calendar that knows when you're
            free.
          </p>
          <a
            href={signInUrl(returnTo)}
            className={`${buttonClass({ variant: "primary", size: "lg" })} mt-6 self-start max-md:self-stretch`}
          >
            Sign in with CMU
          </a>
          <p className="mt-5 flex gap-6 md:hidden">
            <BrowseLinks className="py-1 font-semibold" />
          </p>
          <LoginError className="mt-3" />
          <p className="mt-6 flex gap-4 text-13 font-medium lg:order-last lg:mt-0 lg:py-3.5">
            <a href="https://scottylabs.org">Made by ScottyLabs</a>
            <Link href="/privacy">Privacy</Link>
          </p>
          <Skyline className="-mx-[18px] mt-auto md:-mx-8" />
        </section>
        <div className="px-[18px] pb-10 pt-8 md:px-5 lg:pb-0 lg:pl-0 lg:pr-3 lg:pt-0">
          <CampusPosters />
        </div>
      </main>
    </div>
  );
}
