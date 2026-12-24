import type { IconName } from "../ui/Icon";

type Place = { href: string; label: string; icon: IconName };

/** The four places of the app. */
export const PLACES: Place[] = [
  { href: "/", label: "Calendar", icon: "calendar" },
  { href: "/courses", label: "Courses", icon: "course" },
  { href: "/clubs", label: "Clubs", icon: "clubs" },
  { href: "/events", label: "Events", icon: "events" },
];

/** The place a page belongs to. */
export const placeOf = (pathname: string) => `/${pathname.split("/")[1]}`;
