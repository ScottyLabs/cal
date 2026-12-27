"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useBrowserColor } from "../../hooks/useBrowserColor";
import { useIsMobile } from "../../hooks/useIsMobile";
import { isPersonalPath } from "../../utils/open";

// Apart, so that the front page does not come with the whole app.
const SignedInFrame = dynamic(() => import("./SignedInFrame"));
const SignedOutFrame = dynamic(() => import("./SignedOutFrame"));
const Welcome = dynamic(() => import("../Welcome"));

/** What is around every page. Without signing in, people are welcomed on most of them. */
export default function Shell({ children }: { children: ReactNode }) {
  const { isSignedIn } = useAuth();
  const pathname = usePathname();
  const isMobile = useIsMobile();
  useBrowserColor(isSignedIn && isMobile ? "surface" : "canvas");
  if (isSignedIn) return <SignedInFrame>{children}</SignedInFrame>;
  if (isPersonalPath(pathname)) return <Welcome />;
  return <SignedOutFrame>{children}</SignedOutFrame>;
}
