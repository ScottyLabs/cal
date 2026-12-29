import { useMemo } from "react";
import { useAuth } from "~/context/AuthContext";
import { useNextTheme } from "../../hooks/useNextTheme";
import { FIND_PATH } from "../../utils/open";
import { useAccount } from "../frame/Account";
import type { Option } from "./options";

/** What people call it, beside its title. */
type Named = Option & { names: string[] };

/** Below this it is still the start of too many other words. */
const SHORTEST = 4;

/** What the app itself can do, for who types the start of a name of it. */
export function useAppOptions(term: string): Option[] {
  const account = useAccount();
  const { signOut } = useAuth();
  const { theme = "", next } = useNextTheme();

  const all = useMemo<Named[]>(() => {
    if (!account) return [];
    const { google, schedules, hasEmail, onAsk } = account;
    const email: Named = {
      title: "Email",
      note: "",
      icon: "more",
      act: () => onAsk("email"),
      names: ["reminders", "notifications", "settings", "unsubscribe"],
    };
    return [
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
  if (typed.length < SHORTEST) return [];
  return all.filter(({ title, names }) =>
    [title.toLowerCase(), ...names].some((name) => name.startsWith(typed)),
  );
}
