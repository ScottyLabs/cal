"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { countPageView } from "../utils/pageViews";

// The root layout passes the key and host in at request time. Kennel injects secrets when the service starts, after the Nix build, so they cannot be
// NEXT_PUBLIC_ values inlined by the build.
export default function PostHogPageViews({
  apiKey,
  apiHost,
}: {
  apiKey?: string;
  apiHost?: string;
}) {
  const pathname = usePathname();

  useEffect(() => {
    if (!apiKey || !apiHost) return;
    const count = () => {
      // A tab that was opened behind this one counts once someone looks at it.
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", count);
      countPageView(pathname, apiKey, apiHost).catch((error) =>
        console.error("Failed to count a page view:", error),
      );
    };
    document.addEventListener("visibilitychange", count);
    count();
    return () => document.removeEventListener("visibilitychange", count);
  }, [pathname, apiKey, apiHost]);

  return null;
}
