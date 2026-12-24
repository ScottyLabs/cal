import { FiBookOpen, FiCalendar, FiGrid, FiUsers } from "react-icons/fi";

/** The four places of the app. */
export const PLACES = [
  { href: "/", label: "Calendar", Icon: FiCalendar },
  { href: "/courses", label: "Courses", Icon: FiBookOpen },
  { href: "/clubs", label: "Clubs", Icon: FiUsers },
  { href: "/events", label: "Events", Icon: FiGrid },
];

/** The place a page belongs to. */
export const placeOf = (pathname: string) => `/${pathname.split("/")[1]}`;
