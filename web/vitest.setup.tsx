// vitest.setup.tsx
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, vi } from "vitest";

// Deno's own localStorage is one file on disk, which test files running at once would share. Tests of server code have no jsdom.
const { jsdom } = globalThis as { jsdom?: { window: Window } };
if (jsdom) {
  Object.defineProperty(globalThis, "localStorage", { value: jsdom.window.localStorage });
}

// Testing Library only unmounts automatically when vitest globals are enabled.
afterEach(() => {
  cleanup();
});

vi.mock("~/context/AuthContext", () => {
  const value = {
    user: { sub: "test-sub", email: "test@andrew.cmu.edu", name: "Test User" },
    isSignedIn: true,
    dbUser: {
      id: 1,
      email: "test@andrew.cmu.edu",
      fname: "Test",
      lname: "User",
      calendar_id: null,
      is_site_admin: false,
    },
    signIn: vi.fn(),
    signOut: vi.fn(),
  };
  return {
    useAuth: () => value,
    AuthProvider: ({ children }: { children: ReactNode }) => children,
    SignedIn: ({ children }: { children: ReactNode }) => children,
    SignedOut: () => null,
    signInUrl: (returnTo = "/") => `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`,
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/",
}));

// jsdom has no layout, and server tests have no DOM.
if (typeof Element !== "undefined") Element.prototype.scrollIntoView = () => undefined;

// UserProvider loads the schedule in every test; tests about schedules replace this.
vi.mock("~/app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: () => Promise.resolve({ schedule_id: 1, courses: [], clubs: [] }),
}));
