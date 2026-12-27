/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation.
 */
import "./src/env.js";

/** @type {import("next").NextConfig} */
const config = {
  // Kennel deploys this as a systemd service from a read-only Nix store path.
  // Standalone output traces the exact dependency set into a self-contained server, instead of shipping the whole node_modules tree.
  output: "standalone",
  outputFileTracingIncludes: {
    "/events/\\[id\\]/poster": ["./src/app/fonts/Archivo-Poster.ttf"],
    "/places/\\[code\\]/map.png": ["./src/app/fonts/Archivo-Poster.ttf"],
  },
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
