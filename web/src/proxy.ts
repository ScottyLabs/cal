import { type NextRequest, NextResponse } from "next/server";
import { NONCE, policyWith } from "./server/policy";

/** What a page may load, with a nonce for the scripts of each answer. */
export function proxy(request: NextRequest) {
  const nonce = crypto.randomUUID();
  const policy = policyWith(nonce);
  const headers = new Headers(request.headers);
  headers.set(NONCE, nonce);
  // Next.js finds the nonce for its own scripts in it.
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  // Pages. Next.js has to read this without running it. Files and the routes of signing in have no scripts.
  matcher: ["/((?!api/|_next/|.*[.][a-z0-9]+$).*)"],
};
