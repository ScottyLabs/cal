/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation.
 */
import "./src/env.js";

/** @type {import("next").NextConfig} */
const config = {
  // Kennel deploys this as a systemd service from a read-only Nix store path.
  // Standalone output traces the exact dependency set into a self-contained server, instead of shipping the whole node_modules tree.
  output: "standalone",
  poweredByHeader: false,
  outputFileTracingIncludes: {
    // Each route that ends like one of these, see src/server/linkPicture.tsx.
    "/poster": ["./src/app/fonts/Archivo-Poster.ttf"],
    "/map.png": ["./src/app/fonts/Archivo-Poster.ttf"],
  },
  // The four places are loaded with the page (`prefetch`) and hold nothing that gets old. Next would forget them after five minutes, and then a click without a connection ends the app. In seconds.
  experimental: { staleTimes: { static: 24 * 3600 } },
  // What each page may load is in src/server/policy.ts.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    },
  ],
  // Links from before the calendar had its three lists, and from before a page was managed in its place.
  redirects: async () => [
    {
      source: "/explore",
      has: [{ type: "query", key: "view", value: "clubs" }],
      destination: "/clubs",
      permanent: true,
    },
    { source: "/explore", destination: "/events", permanent: true },
    { source: "/orgs/:id", destination: "/clubs/:id", permanent: true },
    {
      source: "/manager",
      has: [{ type: "query", key: "org", value: "(?<org>\\d+)" }],
      destination: "/clubs/:org?open=manage-:org",
      permanent: true,
    },
  ],
};

export default config;
