/** The header that tells the layout the nonce. */
export const NONCE = "x-nonce";

const originOf = (address?: string) => (address ? new URL(address).origin : "");

/** Scripts only with the nonce, or loaded by one that has it. Styles are also in attributes, where a position on the calendar is. */
export function policyWith(nonce: string) {
  const api = originOf(process.env.NEXT_PUBLIC_API_URL);
  const posthog = originOf(process.env.PUBLIC_POSTHOG_HOST);
  const isDev = process.env.NODE_ENV === "development";
  const rules = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      // For the error messages of React.
      isDev && "'unsafe-eval'",
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    // Logos come from TartanConnect, which sends the browser on to where its files are. A poster is a data URL until it is saved.
    "img-src": [
      "'self'",
      "data:",
      "blob:",
      api,
      "https://tartanconnect.cmu.edu",
      "https://*.campusgroups.com",
    ],
    // PostHog has its settings on a host of their own.
    "connect-src": [
      "'self'",
      "data:",
      api,
      posthog,
      posthog.replace(".i.posthog.com", "-assets.i.posthog.com"),
    ],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(rules)
    .map(([name, sources]) => [name, ...new Set(sources.filter(Boolean))].join(" "))
    .join("; ");
}
