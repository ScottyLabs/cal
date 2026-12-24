"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { signInUrl } from "~/context/AuthContext";
import CampusPosters from "./CampusPosters";
import SignedOutNav from "./SignedOutNav";
import { buttonClass } from "./ui/Button";

const LOGIN_ERRORS: Record<string, string> = {
  access_denied: "Sign-in was cancelled.",
  expired: "That sign-in took too long. Try again.",
};

/** What people see before they sign in: what the app is, and what is on this week. */
export default function Welcome() {
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams());
  const reason = params.get("login_error");
  params.delete("login_error");
  const returnTo = pathname + (params.size > 0 ? `?${params}` : "");

  return (
    <div className="h-full overflow-y-auto">
      <SignedOutNav />
      <main className="mx-auto max-w-[1480px] px-[18px] pb-10 md:px-5 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
        <section className="flex flex-col pb-10 pt-8 md:pt-14 lg:sticky lg:top-0 lg:h-[calc(100dvh-54px)] lg:self-start lg:pb-5 lg:pt-[13vh]">
          <h1 className="num text-balance text-[clamp(56px,16vw,104px)] leading-[0.9] tracking-[-0.03em] lg:text-[clamp(72px,7.6vw,124px)]">
            Everything going on at CMU
          </h1>
          <p className="mt-5 max-w-[34ch] text-[17px] leading-6 text-muted">
            Your classes, your clubs and every event on campus, on one calendar.
          </p>
          <a
            href={signInUrl(returnTo)}
            className={`${buttonClass({ variant: "primary" })} mt-7 !h-12 self-start !px-6 text-[15px] max-md:self-stretch`}
          >
            Sign in with CMU
          </a>
          {reason && (
            <p role="alert" className="mt-3 text-now">
              {LOGIN_ERRORS[reason] ?? "Sign-in failed. Try again."}
            </p>
          )}
          <p className="mt-auto hidden pt-10 text-faint lg:block">
            Made by students in{" "}
            <a href="https://scottylabs.org" className="underline underline-offset-2">
              ScottyLabs
            </a>
          </p>
        </section>
        <CampusPosters />
      </main>
    </div>
  );
}
