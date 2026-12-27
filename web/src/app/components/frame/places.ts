import { memory } from "../../hooks/useRemembered";
import type { IconName } from "../ui/Icon";

type Place = { href: string; label: string; icon: IconName };

/** The four places of the app. */
export const PLACES: Place[] = [
  { href: "/", label: "Calendar", icon: "calendar" },
  { href: "/courses", label: "Courses", icon: "course" },
  { href: "/clubs", label: "Clubs", icon: "clubs" },
  { href: "/events", label: "Events", icon: "events" },
];

/** Of `memory`: how the calendar was left. */
export const CALENDAR_VIEW = "calendar.view";

/** Another place comes back to the calendar as it was. */
export function hrefFrom(pathname: string, href: string) {
  const view = memory.get(CALENDAR_VIEW) as string | undefined;
  return href === "/" && pathname !== "/" && view && view !== "week" ? `/?view=${view}` : href;
}

/** The place a page belongs to. */
export const placeOf = (pathname: string) => `/${pathname.split("/")[1]}`;
