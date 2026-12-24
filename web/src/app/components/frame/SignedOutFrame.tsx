"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { isHostOrEventPath, isScreenPath } from "../../utils/open";
import SignedOutNav from "../SignedOutNav";
import Welcome from "../Welcome";

/** Without signing in, people can read the page of a course, club or event. Everywhere else they are welcomed. */
export default function SignedOutFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();

  if (isScreenPath(pathname)) return children;
  if (!isHostOrEventPath(pathname)) return <Welcome />;
  return (
    <div className="flex h-full flex-col">
      <SignedOutNav returnTo={query ? `${pathname}?${query}` : pathname} />
      <main className="relative min-h-0 flex-1 overflow-y-auto bg-surface md:mx-2 md:mb-2 md:rounded-sheet">
        {children}
      </main>
    </div>
  );
}
