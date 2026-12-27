"use client";

import { useEffect } from "react";
import { withoutSecrets } from "../utils/pageViews";

// The root layout passes the key and host in at request time. Kennel injects secrets when the service starts, after the Nix build, so they cannot be
// NEXT_PUBLIC_ values inlined by the build.
export default function PostHogPageViews({
  apiKey,
  apiHost,
}: {
  apiKey?: string;
  apiHost?: string;
}) {
  useEffect(() => {
    if (!apiKey) return;
    // By itself it is a third of the front page, so it comes after the rest.
    import("posthog-js")
      .then(({ default: posthog }) =>
        posthog.init(apiKey, {
          api_host: apiHost,
          defaults: "2026-08-30",
          // Page views only: no click autocapture, session replay or surveys.
          autocapture: false,
          disable_session_recording: true,
          disable_surveys: true,
          // Its settings on posthog.com could turn these on.
          capture_heatmaps: false,
          capture_dead_clicks: false,
          capture_performance: false,
          capture_exceptions: false,
          disable_external_dependency_loading: true,
          // It would ask for them on every page, with its address.
          advanced_disable_flags: true,
          // Nobody is recognized the next time.
          persistence: "memory",
          before_send: (event) =>
            event && {
              ...event,
              properties: withoutSecrets(event.properties),
              ...(event.$set && { $set: withoutSecrets(event.$set) }),
              ...(event.$set_once && { $set_once: withoutSecrets(event.$set_once) }),
            },
        }),
      )
      .catch((error) => console.error("Failed to load the page counter:", error));
  }, [apiKey, apiHost]);

  return null;
}
