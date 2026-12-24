"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { isHostOrEventPath, isScreenPath } from "../../utils/open";

// Apart, so that the front page does not come with the whole app.
const SignedInFrame = dynamic(() => import("./SignedInFrame"));
const SignedOutFrame = dynamic(() => import("./SignedOutFrame"));
const Welcome = dynamic(() => import("../Welcome"));

/** What is around every page. Without signing in, people are welcomed on most of them. */
export default function Shell({ children }: { children: ReactNode }) {
  const { isSignedIn } = useAuth();
  const pathname = usePathname();
  if (isSignedIn) return <SignedInFrame>{children}</SignedInFrame>;
  if (isScreenPath(pathname) || isHostOrEventPath(pathname)) {
    return <SignedOutFrame>{children}</SignedOutFrame>;
  }
  return <Welcome />;
}
