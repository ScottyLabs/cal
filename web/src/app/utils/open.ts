import { type Session } from "./session";
import { shortName } from "./api/organizations";

/** What the side panel shows. Each course, club and event also has a page of its own, see `pathOf`. */
export type Open =
  | {
      kind: "course";
      number: string;
      /** One meeting of a section. */ event?: number;
      day?: string;
    }
  | { kind: "club"; id: number }
  /** What its people can change of a course or club, beside its page. */
  | { kind: "manage"; id: number }
  | { kind: "event"; id: number; /** YYYY-MM-DD, the next date when left out. */ day?: string }
  /** From the person's own Google Calendar. */
  | { kind: "own"; id: number }
  /** Free time on a day, in minutes from midnight. */
  | { kind: "free"; day: string; start: number; end: number }
  /** The event being written. */
  | { kind: "draft" };

const DAY = String.raw`\d{4}-\d\d-\d\d`;
const COURSE = new RegExp(String.raw`^(\d\d-\d{3})(?:\.(\d+)\.(${DAY}))?$`);
const EVENT = new RegExp(String.raw`^event-(\d+)(?:\.(${DAY}))?$`);
const FREE = new RegExp(String.raw`^free-(${DAY})\.(\d+)\.(\d+)$`);

/** As it is written in the address: "15-122", "club-12", "event-5.2027-02-02". */
export function toParam(open: Open): string {
  switch (open.kind) {
    case "course":
      return open.event ? `${open.number}.${open.event}.${open.day}` : open.number;
    case "event":
      return `event-${open.id}${open.day ? `.${open.day}` : ""}`;
    case "free":
      return `free-${open.day}.${open.start}.${open.end}`;
    case "draft":
      return "draft";
    case "club":
    case "manage":
    case "own":
      return `${open.kind}-${Math.abs(open.id)}`;
  }
}

export function fromParam(param: string | null): Open | null {
  if (!param) return null;
  if (param === "draft") return { kind: "draft" };
  const course = COURSE.exec(param);
  if (course) {
    const [, number, event, day] = course;
    return { kind: "course", number: number!, ...(event && { event: Number(event), day }) };
  }
  const event = EVENT.exec(param);
  if (event) return { kind: "event", id: Number(event[1]), ...(event[2] && { day: event[2] }) };
  const free = FREE.exec(param);
  if (free) return { kind: "free", day: free[1]!, start: Number(free[2]), end: Number(free[3]) };
  const other = /^(club|manage|own)-(\d+)$/.exec(param);
  const id = Number(other?.[2]);
  if (other?.[1] === "own") return { kind: "own", id: -id };
  if (other) return { kind: other[1] as "club" | "manage", id };
  return null;
}

/** The page of its own, which is what a shared link opens. */
export function pathOf(open: Open): string | undefined {
  if (open.kind === "course") return `/courses/${open.number}`;
  if (open.kind === "club") return `/clubs/${open.id}`;
  if (open.kind === "event") return `/events/${open.id}${open.day ? `?day=${open.day}` : ""}`;
  return undefined;
}

/** The page of a course or club with what its people can change open beside it. */
export const managePath = ({ id, name }: { id: number; name: string }) => {
  const number = shortName(name);
  const page = pathOf(number === name ? { kind: "club", id } : { kind: "course", number });
  return `${page}?open=${toParam({ kind: "manage", id })}`;
};

/** The page of one course, club or event, which anyone can read. */
export const isHostOrEventPath = (pathname: string) =>
  /^\/(courses|clubs|events)\/[^/]+/.test(pathname);

/** An event that has no time yet. Someone new sets up beside it, so that their classes are in it. */
export const planPath = (token: string) => `/events/find/${token}`;
export const isPlanPath = (pathname: string) => pathname.startsWith(planPath(""));

/** Where someone who is not signed in is welcomed, because there is nothing to show without knowing who they are. */
export const isPersonalPath = (pathname: string) => /^\/($|(manager|week)\b)/.test(pathname);

/** Without the frame of the app around it. */
export const isScreenPath = (pathname: string) =>
  /^\/(screen|focus|events\/\d+\/print)$/.test(pathname);

/** Whether a page takes all the room, with no panel beside it: those, what site admins have, and the poster of a week. */
export const isWidePath = (pathname: string) =>
  isHostOrEventPath(pathname) || /^\/(manager|week|privacy)\b/.test(pathname);

/** The map of what is on. What is on is listed beside it, in place of the day. */
export const isMapView = (pathname: string, params: URLSearchParams) =>
  pathname === "/events" && params.get("view") === "map";

/** A class opens its course, with that meeting. */
export function openOf(session: Session): Open {
  if (session.kind === "own") return { kind: "own", id: session.event_id };
  if (session.kind === "class") {
    return {
      kind: "course",
      number: shortName(session.host),
      event: session.event_id,
      day: session.day,
    };
  }
  return { kind: "event", id: session.event_id, day: session.day };
}

/** The course or club that holds it. */
export const openHost = (session: Session): Open =>
  /^\d\d-\d{3}\b/.test(session.host)
    ? { kind: "course", number: shortName(session.host) }
    : { kind: "club", id: session.host_id };
