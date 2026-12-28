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
  | {
      kind: "event";
      id: number;
      /** YYYY-MM-DD, the next date when left out. */ day?: string;
      /** Of an event that only people with the link can see. */ key?: string | null;
    }
  /** From the person's own Google Calendar. */
  | { kind: "own"; id: number }
  /** The day in view with what changed, where that is not always beside the page. */
  | { kind: "day" }
  /** Free time on a day, in minutes from midnight. */
  | { kind: "free"; day: string; start: number; end: number }
  /** The event being written. `find`: a new one starts by asking others for a time. */
  | { kind: "draft"; find?: boolean };

const DAY = String.raw`\d{4}-\d\d-\d\d`;
const COURSE = new RegExp(String.raw`^(\d\d-\d{3})(?:\.(\d+)\.(${DAY}))?$`);
const LINK_ID = String.raw`(\d+)(?:-([0-9a-f]+))?`;
const EVENT = new RegExp(String.raw`^event-${LINK_ID}(?:\.(${DAY}))?$`);
const FREE = new RegExp(String.raw`^free-(${DAY})\.(\d+)\.(\d+)$`);

/** What an event is called in its link: "5", or "5-1f0c" when only people with the link can see it. */
export const linkIdOf = ({ id, key }: { id: number; key?: string | null }) =>
  key ? `${id}-${key}` : String(id);

export function fromLinkId(text: string): { id: number; key?: string } | undefined {
  const [, id, key] = new RegExp(`^${LINK_ID}$`).exec(text) ?? [];
  return id === undefined ? undefined : { id: Number(id), ...(key && { key }) };
}

/** As it is written in the address: "15-122", "club-12", "event-5.2027-02-02". */
export function toParam(open: Open): string {
  switch (open.kind) {
    case "course":
      return open.event ? `${open.number}.${open.event}.${open.day}` : open.number;
    case "event":
      return `event-${linkIdOf(open)}${open.day ? `.${open.day}` : ""}`;
    case "free":
      return `free-${open.day}.${open.start}.${open.end}`;
    case "draft":
      return open.find ? "find" : open.kind;
    case "day":
      return open.kind;
    case "club":
    case "manage":
    case "own":
      return `${open.kind}-${Math.abs(open.id)}`;
  }
}

export function fromParam(param: string | null): Open | null {
  if (!param) return null;
  if (param === "draft" || param === "day") return { kind: param };
  if (param === "find") return { kind: "draft", find: true };
  const course = COURSE.exec(param);
  if (course) {
    const [, number, event, day] = course;
    return { kind: "course", number: number!, ...(event && { event: Number(event), day }) };
  }
  const event = EVENT.exec(param);
  if (event) {
    const [, id, key, day] = event;
    return { kind: "event", id: Number(id), ...(day && { day }), ...(key && { key }) };
  }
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
  if (open.kind === "event")
    return `/events/${linkIdOf(open)}${open.day ? `?day=${open.day}` : ""}`;
  return undefined;
}

/** The screen at its door on one day, where guests check in. */
export const doorPath = (event: { id: number; key?: string | null }, day: string) =>
  `/events/${linkIdOf(event)}/door?day=${day}`;

/** The page of a course or club with what its people can change open beside it. */
export const managePath = (host: { id: number; name: string }) =>
  `${pathOf(openHost(host))}?open=${toParam({ kind: "manage", id: host.id })}`;

/** The page of one course, club or event, which anyone can read. */
export const isHostOrEventPath = (pathname: string) =>
  /^\/(courses|clubs|events)\/[^/]+/.test(pathname);

/** Where one starts. */
export const FIND_PATH = "/?open=find";

/** An event that has no time yet. Someone new can add their courses beside it, so that their classes are in it. */
export const planPath = (token: string) => `/events/find/${token}`;
export const isPlanPath = (pathname: string) => pathname.startsWith(planPath(""));

/** Where someone who is not signed in is welcomed, because there is nothing to show without knowing who they are. */
export const isPersonalPath = (pathname: string) => /^\/($|(manager|week)\b)/.test(pathname);

/** Without the frame of the app around it. */
export const isScreenPath = (pathname: string) =>
  /^\/(screen|focus|events\/[^/]+\/(print|door))$/.test(pathname);

/** Whether a page takes all the room, with no panel beside it: those, what site admins have, and the poster of a week. */
export const isWidePath = (pathname: string) =>
  isHostOrEventPath(pathname) || /^\/(manager|week|privacy)\b/.test(pathname);

/** Events as a map. */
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
  return { kind: "event", id: session.event_id, day: session.day, key: session.key };
}

/** The course or club with this name. */
export function openHost({ id, name }: { id: number; name: string }): Open {
  const number = shortName(name);
  return number === name ? { kind: "club", id } : { kind: "course", number };
}
