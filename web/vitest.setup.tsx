// vitest.setup.tsx
import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, vi } from "vitest";
import { forgetAll } from "~/app/data/store";

// The first test of a file loads the code of its page, which takes a busy computer more than the usual second.
configure({ asyncUtilTimeout: 5000 });

// Deno's own localStorage is one file on disk, which test files running at once would share. Tests of server code have no jsdom.
const { jsdom } = globalThis as { jsdom?: { window: Window } };
if (jsdom) {
  Object.defineProperty(globalThis, "localStorage", { value: jsdom.window.localStorage });
}

// That of Deno sends events that jsdom does not know. A test of other tabs brings its own.
Reflect.deleteProperty(globalThis, "BroadcastChannel");

// To find something by its role, Testing Library asks for the styles of every element, which jsdom works out anew each time. That was half the time of these tests. There are no stylesheets here, so its tag and its own style say all of it.
if (jsdom) {
  const compute = window.getComputedStyle.bind(window);
  const displays = new Map<string, string>();
  const none = { getPropertyValue: () => "" };
  const styleOf = ({ style, tagName, hidden }: HTMLElement) => {
    const kind = `${tagName} ${hidden}`;
    if (!displays.has(kind)) {
      const plain = document.createElement(tagName);
      plain.hidden = hidden;
      document.body.append(plain);
      displays.set(kind, compute(plain).display);
      plain.remove();
    }
    const own: Record<string, string> = {
      display: style.display || displays.get(kind)!,
      visibility: style.visibility || "visible",
      opacity: style.opacity || "1",
    };
    const getPropertyValue = (name: string) => own[name] ?? style.getPropertyValue(name);
    return { ...own, getPropertyValue };
  };
  window.getComputedStyle = ((element: HTMLElement, pseudo?: string) =>
    pseudo ? none : styleOf(element)) as typeof window.getComputedStyle;
}

// Testing Library only unmounts automatically when vitest globals are enabled.
afterEach(() => {
  cleanup();
  forgetAll();
  if (jsdom) window.history.replaceState(null, "", "/");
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
      has_email: false,
    },
    signIn: vi.fn(),
    signOut: vi.fn(),
  };
  return {
    useAuth: () => value,
    AuthProvider: ({ children }: { children: ReactNode }) => children,
    signInUrl: (returnTo = "/") => `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`,
  };
});

// Next follows the address of the browser, also when it is changed with history.pushState.
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (notify: () => void) => {
    const { pushState, replaceState } = window.history;
    window.history.pushState = (...args) => (pushState.apply(window.history, args), notify());
    window.history.replaceState = (...args) => (replaceState.apply(window.history, args), notify());
    window.addEventListener("popstate", notify);
    return () => {
      Object.assign(window.history, { pushState, replaceState });
      window.removeEventListener("popstate", notify);
    };
  };
  const useAddress = (part: "search" | "pathname") =>
    useSyncExternalStore(subscribe, () => window.location[part]);
  const router = { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
  return {
    useRouter: () => router,
    usePathname: () => useAddress("pathname"),
    notFound: () => {
      throw new Error("NEXT_NOT_FOUND");
    },
    useSearchParams: () => new URLSearchParams(useAddress("search")),
  };
});

// jsdom has no layout, and server tests have no DOM.
if (typeof Element !== "undefined") Element.prototype.scrollIntoView = () => undefined;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// The calendar asks for them in every test; the ones about them replace this.
vi.mock("~/app/utils/api/academicDates", () => ({
  fetchAcademicDates: vi.fn(() => Promise.resolve([])),
}));

// ScheduleProvider loads the schedule in every test; tests about schedules replace this.
vi.mock("~/app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: () =>
    Promise.resolve({ schedule_id: 1, name: "Spring 2027", courses: [], clubs: [] }),
}));

// Nobody has a Google Calendar, except in the tests about that.
vi.mock("~/app/utils/api/googleCalendar", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkGoogleAuthStatus: vi.fn(() => Promise.resolve({ authorized: false, expired: false })),
}));

// The day waits for them; the tests about updates replace this.
vi.mock("~/app/utils/api/updates", () => ({
  fetchUpdates: vi.fn(() => Promise.resolve({ at: "2027-02-02T15:00:00Z", updates: [] })),
  seeUpdates: vi.fn(() => Promise.resolve()),
}));

// The day and an open event ask for the walks; the tests about places replace this.
vi.mock("~/app/utils/api/places", () => ({
  fetchPlaces: vi.fn(() => Promise.resolve([])),
  fetchWalks: vi.fn(() => Promise.resolve({})),
}));
