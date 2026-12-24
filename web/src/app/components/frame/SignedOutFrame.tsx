"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { isScreenPath } from "../../utils/open";
import SignedOutNav from "../SignedOutNav";
import Providers from "./Providers";

/** Around the page of a course, club or event, which people can read without signing in. */
export default function SignedOutFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();

  return (
    <Providers>
      {isScreenPath(pathname) ? (
        children
      ) : (
        <div className="flex h-full flex-col">
          <SignedOutNav returnTo={query ? `${pathname}?${query}` : pathname} />
          <main className="relative min-h-0 flex-1 overflow-y-auto bg-surface md:mx-2 md:mb-2 md:rounded-sheet">
            {children}
          </main>
        </div>
      )}
    </Providers>
  );
}
