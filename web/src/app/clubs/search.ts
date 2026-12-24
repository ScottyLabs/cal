import type { ClubListing } from "../utils/types";

/** What people look for, and the TartanConnect categories that are it. */
const KINDS = {
  Social: ["Social"],
  Tech: ["Technology"],
  Performing: ["Performance/Artistic"],
  Sports: ["Club Sports/Recreation", "Martial Arts"],
  Music: ["Music-focused"],
  Dance: ["Dance-focused"],
  Cultures: ["International/Multicultural Advancement"],
  Making: ["Maker Activities"],
  Service: ["Civic Engagement"],
};
type KindName = keyof typeof KINDS;
/** Empty for every kind. */
export type Kind = KindName | "";

const NAMES = Object.keys(KINDS) as KindName[];
export const KIND_OPTIONS = {
  "": "All",
  ...Object.fromEntries(NAMES.map((name) => [name, name])),
} as Record<Kind, string>;

// Case, accents and punctuation do not matter: "mens" finds "Men's".
const wordsOf = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\p{M}'\u2019]/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

// With a space before every word, to find the start of one.
const toKey = (words: string[]) => words.map((word) => ` ${word}`).join("");

export type SearchableClub = {
  club: ClubListing;
  kinds: Kind[];
  nameKey: string;
  /** The name from each of its words on, without spaces: "boardgame" and "acappella" are in it. */
  joinedKey: string;
  tagKey: string;
  aboutKey: string;
};

export function toSearchable(club: ClubListing): SearchableClub {
  const kinds = NAMES.filter((kind) => KINDS[kind].some((tag) => club.tags.includes(tag)));
  const name = wordsOf(club.name);
  return {
    club,
    kinds,
    nameKey: toKey(name),
    joinedKey: toKey(name.map((_, i) => name.slice(i).join(""))),
    tagKey: toKey(wordsOf([...club.tags, ...kinds].join(" "))),
    aboutKey: toKey(wordsOf(club.about ?? "")),
  };
}

/** The clubs of a kind that have every word of `term`: in their name first, then in their tags, then in what they say about themselves. */
export function findClubs(clubs: SearchableClub[], term: string, kind: Kind) {
  const words = wordsOf(term);
  const rank = ({ nameKey, joinedKey, tagKey, aboutKey }: SearchableClub) => {
    const places = [
      (word: string) => joinedKey.includes(` ${word}`),
      (word: string) => nameKey.includes(word),
      (word: string) => tagKey.includes(` ${word}`),
      (word: string) => aboutKey.includes(` ${word}`),
    ];
    const found = words.map((word) => places.findIndex((isIn) => isIn(word)));
    return found.includes(-1) ? -1 : Math.max(0, ...found);
  };

  const ranked: ClubListing[][] = [[], [], [], []];
  for (const club of clubs) {
    if (!kind || club.kinds.includes(kind)) ranked[rank(club)]?.push(club.club);
  }
  return ranked.flat();
}
