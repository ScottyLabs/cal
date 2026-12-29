// Browser-side access token handling. The token comes from our own
// GET /api/auth/token (which refreshes it from the httpOnly session cookie) and lives only in memory here, never in localStorage.

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

// Refresh this long before expiry so a token never lapses in flight.
const EARLY_REFRESH_MS = 30_000;

let cached: CachedToken | null = null;
let inflight: Promise<string | null> | null = null;
let signedOutHandler: ((isOther: boolean) => void) | null = null;
// Whom the page is for. Set by AuthProvider from the server-rendered session, so anonymous pages never call /api/auth/token.
let person: string | null = null;

export function setPerson(sub: string | null): void {
  person = sub;
  if (!sub) cached = null;
}

/** Called once by AuthProvider; runs when the server says the session is over, or that it is that of someone else (`isOther`) who signed in in another tab. */
export function onSignedOut(handler: (isOther: boolean) => void): void {
  signedOutHandler = handler;
}

/** Signs out a browser whose account is gone. */
export async function endSession(): Promise<void> {
  if (!person) return;
  person = null;
  cached = null;
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  signedOutHandler?.(false);
}

export function clearAccessToken(): void {
  cached = null;
}

function end(isOther: boolean) {
  if (!person) return;
  person = null;
  signedOutHandler?.(isOther);
}

async function fetchToken(force: boolean): Promise<string | null> {
  const res = await fetch(`/api/auth/token${force ? "?force=1" : ""}`, {
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401) {
    cached = null;
    end(false);
    return null;
  }
  if (!res.ok) {
    throw new Error(`Could not get an access token (${res.status})`);
  }
  const body = (await res.json()) as CachedToken & { sub: string };
  if (body.sub !== person) {
    end(true);
    return null;
  }
  cached = body;
  return body.accessToken;
}

/**
 * A valid access token for the API, or null when signed out. Concurrent
 * callers share one request to /api/auth/token.
 */
export async function getAccessToken(opts: { force?: boolean } = {}): Promise<string | null> {
  if (typeof window === "undefined" || !person) return null;
  if (!opts.force && cached && cached.expiresAt - Date.now() > EARLY_REFRESH_MS) {
    return cached.accessToken;
  }
  inflight ??= fetchToken(Boolean(opts.force)).finally(() => {
    inflight = null;
  });
  return inflight;
}
