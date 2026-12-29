import { BUILDINGS, NAMED_ROOMS } from "./buildings";
import type { Session } from "./session";

export type Place = {
  kind: "room" | "building" | "online" | "address" | "source" | "unknown" | "text";
  /** What to show. */
  text: string;
  href?: string;
  /** To the building, from where the person is. */
  directions?: string;
  /** The code of that building. */
  building?: string;
  /** What `text` leaves out of it: "Doherty Hall, floor 1". */
  detail?: string;
  /** Its source does not say where it is, but its text names this place. Always say so beside it. */
  isInText?: boolean;
};

// What imports have when there is no place: words for it, and the city of a course section without a room.
const UNKNOWN =
  /^(|tb[ad]|dnm|n\/a|none|null|unknown( location)?|no location( recorded)?|[^,\d]+, (Pennsylvania|New York|California|District of Columbia(:\w+)?|Qatar|Rwanda|Portugal))$/i;
const PITTSBURGH = "Pittsburgh, Pennsylvania";
const AT_TARTANCONNECT = /^(see tartanconnect$|private location\b)/i;
const ONLINE = /^(virtual|online|remote|zoom)\b/i;
const MEETING = /(^|\.)(zoom\.us|teams\.microsoft\.com|meet\.google\.com|webex\.com)$/;
const LINK = /https?:\/\/[^\s<>"]+/i;

const STREET = String.raw`(?:[\w.'-]+\s+){1,4}(?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Dr|Drive|Ln|Lane|Way|Pl|Place)\b`;
const ADDRESS = new RegExp(String.raw`\b\d+\s+${STREET}|\b[A-Z]{2} \d{5}\b`);
// Google Calendar puts it after the name of a building.
const ADDRESS_AFTER = new RegExp(String.raw`,\s*((\d+\s+)?${STREET}\.?\s*(,.*)?|Pittsburgh\b.*)$`);
// Pitt has buildings with the same names.
const ELSEWHERE = /\bPitt\b|\bUniversity of\b|\b[A-Z]{2} (?!15213|15289)\d{5}\b/;

const NUMBER = String.raw`((?:(?:LL|[A-FM])\d{2,4}|\d{3,4})[A-Z]{0,2})(?!\w|\.\w|\s+${STREET})`;
const LEVEL = String.raw`(?:\d(?:st|nd|rd|th)|first|second|third|fourth|fifth|ground) floor|basement|lobby`;

const codeOf = new Map(
  Object.entries(BUILDINGS).flatMap(([code, { names, short = [] }]) =>
    [code, ...names, ...short].map((name) => [name.toLowerCase(), code] as const),
  ),
);
const longestFirst = [...codeOf.keys()].sort((a, b) => b.length - a.length).join("|");

/** A building, and the room or floor that follows. */
const BUILDING = new RegExp(
  String.raw`\b(${longestFirst})(?:[\s,:-]*(?:(?:Room|Rm\.?)\s*)?${NUMBER}|\s+(${LEVEL})\b|\b)`,
  "gi",
);
const MORE_ROOMS = new RegExp(String.raw`^\s*(?:,|&|/|-|and\b|or\b)\s*(?:and\s+)?${NUMBER}`, "i");
const ROOM_APART = new RegExp(String.raw`\b(?:Room|Rm\.?)\s*${NUMBER}|\(${NUMBER}\)`, "i");

function buildingsIn(text: string) {
  return [...text.matchAll(BUILDING)].flatMap((match) => {
    const [found, name = "", room, level] = match;
    const code = codeOf.get(name.toLowerCase())!;
    const isCode = name.toUpperCase() === code;
    // "an 1800" is not Ansys Hall.
    if (isCode && name !== code && found !== text) return [];

    const rest = text.slice(match.index + found.length);
    const isFullName = BUILDINGS[code]!.names.some(
      (full) => full.toLowerCase() === name.toLowerCase(),
    );
    // Two letters can be a state.
    const isAlone =
      found === text ||
      (name.length > 2 &&
        /(^|[,(/-]\s*)$/.test(text.slice(0, match.index)) &&
        /^\s*($|[,)/-])/.test(rest));
    if (!room && !level && !isFullName && !isAlone) return [];
    return [{ code, found, rest, room, spoken: isCode || isFullName ? code : name }];
  });
}

/** The first part of the number of a room. */
const floorOf = (room = "") => room.toUpperCase().match(/^(LL|[A-FM]|\d)/)?.[0];

/** Its number, if CMU Maps has a plan of the floor it is on. */
function onMaps(code: string, room?: string) {
  const level = floorOf(room);
  return level && BUILDINGS[code]!.floors?.split(" ").includes(level)
    ? room!.toUpperCase()
    : undefined;
}

const onGoogleMaps = (text: string, query: string): Place => ({
  kind: "address",
  text,
  href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
});

/** To the building also for a room, because the way inside is only for people who are signed in to CMU Maps. */
function directionsTo(code: string) {
  const { door, offMaps } = BUILDINGS[code]!;
  if (offMaps) {
    return `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${offMaps}`;
  }
  const to = door ?? code;
  return `https://cmumaps.com/${to}?src=user&dst=${to}`;
}

function detailOf(text: string, code: string, room?: string) {
  const { names } = BUILDINGS[code]!;
  const isSaid = names.some((name) => text.toLowerCase().includes(name.toLowerCase()));
  const parts = [isSaid ? "" : names[0]!, room ? `floor ${floorOf(room)}` : ""];
  const detail = parts.filter(Boolean).join(", ");
  return detail.charAt(0).toUpperCase() + detail.slice(1);
}

function onCampus(text: string, map: string): Place {
  const [building = "", room] = map.split("-");
  return {
    kind: room ? "room" : "building",
    text,
    href: `https://cmumaps.com/${map}`,
    directions: directionsTo(building),
    building,
    detail: detailOf(text, building, room),
  };
}

function campusPlace(location: string): Place | undefined {
  const text = location.replace(ADDRESS_AFTER, "");
  const found = buildingsIn(text);
  const first = found[0];
  // Several buildings are several places.
  if (found.some(({ code }) => code !== first!.code)) return undefined;

  const named = NAMED_ROOMS.find(([name]) => name.test(text))?.[1];
  if (!first) return named ? onCampus(text, named) : undefined;

  const { code } = first;
  const numbered = found.find(({ room }) => room);
  if (numbered) {
    const room = onMaps(code, numbered.room);
    if (!room || MORE_ROOMS.test(numbered.rest)) return onCampus(text, code);
    return onCampus(text.replace(numbered.found, `${numbered.spoken} ${room}`), `${code}-${room}`);
  }
  if (named?.startsWith(code)) return onCampus(text, named);
  const apart = text.match(ROOM_APART);
  const room = onMaps(code, apart?.[1] ?? apart?.[2]);
  if (room) return onCampus(text, `${code}-${room}`);
  // Of "Gates and Hillman Centers, 3, Gates Hillman Complex, 4902 Forbes Ave" the name is enough.
  const end = text.length - first.rest.length;
  return onCampus(text === location ? text : text.slice(0, end), code);
}

/** What a place in an import, or one that a person typed, says and where it links. It stays as written unless it is certain. */
export function placeOf(location: string, campus = PITTSBURGH): Place {
  const written = location.trim().replaceAll(/\s+/g, " ");
  if (UNKNOWN.test(written)) return { kind: "unknown", text: "Location TBA" };
  if (AT_TARTANCONNECT.test(written))
    return { kind: "source", text: "See location on TartanConnect" };
  if (/^see event page$/i.test(written)) {
    return { kind: "source", text: "See location on the original page" };
  }

  if (campus !== PITTSBURGH) {
    return onGoogleMaps(written, `${written}, Carnegie Mellon University, ${campus}`);
  }

  const link = written.match(LINK)?.[0];
  const host = link?.split("/")[2]!.replace(/^www\./, "");
  const text = link ? written.replace(link, host!) : written;

  const known = ELSEWHERE.test(text) ? undefined : campusPlace(text);
  if (known) return known;
  if (link) return { kind: MEETING.test(host!) ? "online" : "text", text, href: link };
  if (ONLINE.test(text)) return { kind: "online", text };
  if (ADDRESS.test(text)) return onGoogleMaps(text, text);
  return { kind: "text", text };
}

const isKnown = ({ kind }: Place) => kind !== "unknown" && kind !== "source";

/** The place in a line of other text, and nothing when it is not known. */
export function placeText(location: string) {
  const place = placeOf(location);
  return isKnown(place) ? place.text : "";
}

type Located = Pick<Session, "location" | "campus" | "place_in_text">;

/** Where an event is, as its source says, or else as its text does. */
export function whereOf({ location, campus, place_in_text }: Located): Place {
  const place = placeOf(location, campus);
  if (isKnown(place) || !place_in_text) return place;
  return { ...placeOf(place_in_text), isInText: true };
}

/** Where an event is that is not in a building of ours. */
export function apartFrom(session: Located) {
  const place = whereOf(session);
  if (!isKnown(place)) return "Location TBA";
  if (place.kind === "address" || ELSEWHERE.test(place.text)) return "Off campus";
  return "Other locations";
}

/** The same in a line of other text. */
export function whereText(session: Located) {
  const place = whereOf(session);
  if (!isKnown(place)) return "";
  return place.isInText ? `Probably ${place.text}` : place.text;
}

/** What is around the name of a building: "The ... (MCS), Room" */
const AROUND = /^(?:[\s,:;-]|\([^)]*\)|(?:room|rm\.?)(?=\s))+|[\s,:;-]+$/gi;

/** In a list, where the page of the event has the rest: "WEH 5202", "Wiegand Gymnasium, CUC", "Hunt Library". */
export function whereShort(session: Located) {
  const place = whereOf(session);
  const { text, building: code, href } = place;
  if (!isKnown(place) || !code) return whereText(session);
  // One that has a name is known by that, and not by its number.
  const room = href?.split(`/${code}-`)[1];
  const isNumbered = !!room && text.toUpperCase().includes(room);
  const { names } = BUILDINGS[code]!;
  const written = [...names, code]
    .sort((a, b) => b.length - a.length)
    .find((name) => text.toLowerCase().includes(name.toLowerCase()));
  let short = isNumbered ? `${code} ${room}` : text;
  if (!isNumbered && written) {
    const at = text.toLowerCase().indexOf(written.toLowerCase());
    const parts = [text.slice(0, at), text.slice(at + written.length)];
    const [before = "", after = ""] = parts.map((part) => part.replaceAll(AROUND, ""));
    const own = [before, after]
      .filter((part) => part && !/^(the|(the )?jared l\.)$/i.test(part))
      .join(", ");
    if (own) {
      // "348 Conference Room" is known by its number, but "4401 and 4405" are two.
      const number = /^\w?\d+\w*(?= \D*$)/.exec(own)?.[0];
      short = /^\w?\d/.test(own) ? `${code} ${number ?? own}` : `${own}, ${code}`;
    }
  }
  return place.isInText ? `Probably ${short}` : short;
}
