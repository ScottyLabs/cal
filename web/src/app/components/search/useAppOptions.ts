import { useMemo } from "react";
import { useAuth } from "~/context/AuthContext";
import { useNextTheme } from "../../hooks/useNextTheme";
import { FIND_PATH } from "../../utils/open";
import { useAccount } from "../frame/Account";
import type { Option } from "./options";

/** What people call it, beside its title. */
type Named = Option & { names: string[] };

/** Before anything is typed. */
const FIRST = new Set([
  "Map of campus",
  "Find a time",
  "Host an event",
  "Focus",
  "Share your week",
]);

/** Below this it is still the start of too many other words. */
const SHORTEST = 4;

/** What everyone can see. */
const PAGES: Named[] = [
  {
    title: "Events",
    note: "",
    icon: "events",
    path: "/events",
    names: ["events", "what's on", "whats on", "happening"],
  },
  {
    title: "Map of campus",
    note: "What's on, by building",
    icon: "pin",
    path: "/events?view=map",
    names: ["map", "campus map", "buildings"],
  },
  { title: "Privacy", note: "", icon: "more", path: "/privacy", names: ["privacy", "data"] },
];

/** What the app itself can do: for who types the start of a name of it, and before that what it is good for. */
export function useAppOptions(term: string): Option[] {
  const account = useAccount();
  const { signOut } = useAuth();
  const { theme = "", next } = useNextTheme();

  const all = useMemo<Named[]>(() => {
    if (!account) return PAGES;
    const { google, schedules, hasEmail, onAsk } = account;
    const email: Named = {
      title: "Email",
      note: "",
      icon: "more",
      act: () => onAsk("email"),
      names: ["reminders", "notifications", "settings", "unsubscribe"],
    };
    return [
      ...PAGES,
      {
        title: "Find a time",
        note: "With others",
        path: FIND_PATH,
        names: ["when2meet", "doodle", "availability", "schedule a meeting"],
      },
      {
        title: "Host an event",
        note: "",
        icon: "plus",
        path: "/?open=draft",
        names: ["create event", "create an event", "add event", "add an event", "new event"],
      },
      {
        title: "Focus",
        note: "Your day, full screen",
        icon: "clock",
        path: "/focus",
        names: ["focus", "full screen", "timer"],
      },
      {
        title: "Your courses",
        note: "Add or drop",
        icon: "course",
        path: "/courses",
        names: ["add drop", "add/drop", "add course", "add a course", "add class", "drop", "sio"],
      },
      {
        title: "Share your week",
        note: "",
        icon: "calendar",
        path: "/week",
        names: ["share my week"],
      },
      {
        title: google.label,
        note: google.isConnected ? "Connected" : "",
        icon: "calendar",
        act: google.open,
        names: ["google calendar", "gcal", "sync", "reminders", "notifications", "settings"],
      },
      {
        title: "Add to another calendar",
        note: "",
        icon: "calendar",
        act: schedules.subscribe,
        names: ["apple calendar", "outlook", "ical", "export", "subscribe"],
      },
      ...(hasEmail ? [email] : []),
      {
        title: "Theme",
        note: theme,
        icon: "moon",
        act: next,
        names: ["dark mode", "light mode", "appearance", "settings"],
      },
      {
        title: "Send feedback",
        note: "",
        icon: "more",
        act: () => onAsk("feedback"),
        names: ["feedback", "report a problem", "report a bug", "help", "contact"],
      },
      {
        title: "Sign out",
        note: "",
        icon: "more",
        act: () => void signOut(),
        names: ["log out", "logout"],
      },
      {
        title: "Delete account",
        note: "",
        icon: "more",
        act: () => onAsk("delete"),
        names: ["delete my account"],
      },
    ];
  }, [account, signOut, theme, next]);

  const typed = term.toLowerCase();
  if (!typed) return all.filter(({ title }) => FIRST.has(title));
  if (typed.length < SHORTEST && !all.some(({ names }) => names.includes(typed))) return [];
  return all.filter(({ title, names }) =>
    [title.toLowerCase(), ...names].some((name) => name.startsWith(typed)),
  );
}
