"use client";

// Signed-in state for client components. The server layout reads the encrypted session cookie and passes the profile in, so signed-in state is known on the first render. `dbUser` is the API's own users row (GET /me), which the
// API creates or links on the first authenticated call.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { signedOutUrl } from "~/app/components/LoginError";
import { forgetAll } from "~/app/data/store";
import { apiGet } from "~/app/utils/api/api";
import { leaveGoogle } from "~/app/utils/api/googleCalendar";
import { clearAccessToken, onSignedOut, setPerson } from "~/app/utils/api/token";

export interface AuthProfile {
  sub: string;
  email?: string;
  name?: string;
  givenName?: string;
  familyName?: string;
}

export interface DbUser {
  id: number;
  email: string;
  fname: string | null;
  lname: string | null;
  calendar_id: string | null;
  is_site_admin: boolean;
  /** Whether any email is sent at all. */
  has_email: boolean;
  /** Where their own events are, once they have hosted one. */
  host_id?: number | null;
}

interface AuthContextValue {
  user: AuthProfile | null;
  isSignedIn: boolean;
  dbUser: DbUser | null;
  signIn: (returnTo?: string) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function currentPath(): string {
  return window.location.pathname + window.location.search;
}

export function signInUrl(returnTo = "/"): string {
  return `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
}

/** Whoever uses this browser next has no business in their Google Calendar. */
const forgetGoogle = () =>
  leaveGoogle().catch((error: unknown) =>
    console.error("Failed to forget the access to Google", error),
  );

export function AuthProvider({
  initialUser,
  children,
}: {
  initialUser: AuthProfile | null;
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<AuthProfile | null>(initialUser);
  const [dbUser, setDbUser] = useState<DbUser | null>(null);

  /** They hear of it when the person signs out here. */
  const otherTabs = useRef<BroadcastChannel>(undefined);

  // Before any child effect can call the API.
  setPerson(user?.sub ?? null);

  useEffect(() => {
    // The Keycloak session ended, or is that of someone else; render the server layout again.
    const leave = () => {
      setUser(null);
      setDbUser(null);
      forgetAll();
    };
    // Once the page has let go of what it would ask about.
    const reload = () => setTimeout(() => window.location.reload());
    onSignedOut((isOther) => {
      leave();
      if (isOther) reload();
      else void forgetGoogle().then(() => window.location.replace(signedOutUrl()));
    });
    const tabs = new BroadcastChannel("signedOut");
    tabs.addEventListener("message", () => {
      leave();
      reload();
    });
    otherTabs.current = tabs;
    return () => tabs.close();
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    apiGet<DbUser>("/me")
      .then((me) => {
        if (!cancelled) setDbUser(me);
      })
      .catch((err) => console.error("Failed to load the signed-in user:", err));
    return () => {
      cancelled = true;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only for another person
  }, [user?.sub]);

  const signIn = useCallback((returnTo?: string) => {
    window.location.assign(signInUrl(returnTo ?? currentPath()));
  }, []);

  const signOut = useCallback(async () => {
    await forgetGoogle();
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a channel has none
      otherTabs.current?.postMessage("");
    } finally {
      clearAccessToken();
      window.location.assign("/");
    }
  }, []);

  const value = useMemo(
    () => ({ user, isSignedIn: user !== null, dbUser, signIn, signOut }),
    [user, dbUser, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
