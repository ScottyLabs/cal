import type { MetadataRoute } from "next";
import { campusNow } from "./utils/clock";
import { addDays, dayKey } from "./utils/days";
import type { Session } from "./utils/session";
import { fetchPublic } from "./utils/shared";
import type { ClubListing } from "./utils/types";

export const dynamic = "force-dynamic";

/** The most that the API says at once. */
const DAYS = 42;

/** Every page that anyone can read: the clubs, the courses of this semester, and the events of the next weeks. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const today = campusNow();
  const [clubs, directory, events] = await Promise.all([
    fetchPublic<Pick<ClubListing, "id">[]>("/clubs"),
    fetchPublic<{ courses: [id: number, number: string][] }>("/courses"),
    fetchPublic<Pick<Session, "event_id">[]>(
      `/calendar/campus?start=${dayKey(today)}&end=${dayKey(addDays(today, DAYS))}`,
    ),
  ]);
  // A short one would say that the rest is gone.
  if (!clubs || !directory || !events) throw new Error("The API did not answer");
  return [
    "",
    "/events",
    "/clubs",
    "/courses",
    ...new Set(events.map(({ event_id: id }) => `/events/${id}`)),
    ...clubs.map(({ id }) => `/clubs/${id}`),
    ...directory.courses.map(([, number]) => `/courses/${number}`),
  ].map((path) => ({ url: `${process.env.APP_URL}${path}` }));
}
