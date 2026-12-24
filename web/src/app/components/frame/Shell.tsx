"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "~/context/AuthContext";

// Apart, so that the front page does not come with the whole app.
const SignedInFrame = dynamic(() => import("./SignedInFrame"));
const SignedOutFrame = dynamic(() => import("./SignedOutFrame"));

/** What is around every page. */
export default function Shell({ children }: { children: ReactNode }) {
  const { isSignedIn } = useAuth();
  return isSignedIn ? (
    <SignedInFrame>{children}</SignedInFrame>
  ) : (
    <SignedOutFrame>{children}</SignedOutFrame>
  );
}
