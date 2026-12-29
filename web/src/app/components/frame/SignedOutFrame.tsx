"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useSharedLink } from "../../hooks/useSharedLink";
import { isScreenPath } from "../../utils/open";
import LoginError, { useReturnTo } from "../LoginError";
import SignedOutNav from "../SignedOutNav";
import PhoneTabs from "./PhoneTabs";
import Providers from "./Providers";

/** Around the page of a course, club or event, which people can read without signing in. */
export default function SignedOutFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const returnTo = useReturnTo(pathname);
  useSharedLink();

  return (
    <Providers>
      {isScreenPath(pathname) ? (
        <>
          {children}
          <LoginError className="fixed inset-x-0 top-0 z-30 bg-surface px-[18px] py-3 text-center" />
        </>
      ) : (
        <div className="flex h-full flex-col">
          <SignedOutNav returnTo={returnTo} />
          <LoginError className="px-[18px] pb-3 md:px-5" />
          <main className="relative min-h-0 flex-1 overflow-y-auto bg-surface md:mx-2 md:mb-2 md:rounded-sheet">
            {children}
          </main>
          <PhoneTabs />
        </div>
      )}
    </Providers>
  );
}
