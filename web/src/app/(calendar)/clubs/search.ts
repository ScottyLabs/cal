import type { ClubListing } from "../../utils/types";

/** What people look for, and the TartanConnect categories that are it. */
const KINDS: Record<string, string[]> = {
  Sports: ["Club Sports/Recreation", "Martial Arts"],
  "Arts and media": [
    "Performance/Artistic",
    "Music-focused",
    "Dance-focused",
    "Media/Publications",
  ],
  Games: ["Gaming"],
  "Tech and making": ["Technology", "Maker Activities"],
  "Academics and careers": ["Professional/Academic", "Professional", "Honor Society"],
  "Culture and identity": [
    "International/Multicultural Advancement",
    "Diversity",
    "Affinity-based",
    "Gender-focused",
    "LGBTQIAA+",
  ],
  Faith: ["Religious/Spiritual"],
  "Volunteering and causes": [
    "Civic Engagement",
    "Philanthropy",
    "Political/Advocacy",
    "Sustainability",
  ],
  "Fraternities and sororities": ["Greek-lettered"],
  "Graduate students": ["Grad-focused"],
};
export const KIND_NAMES = Object.keys(KINDS);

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
  kinds: string[];
  nameKey: string;
  /** The name from each of its words on, without spaces: "boardgame" and "acappella" are in it. */
  joinedKey: string;
  tagKey: string;
  aboutKey: string;
};

export function toSearchable(club: ClubListing): SearchableClub {
  const kinds = KIND_NAMES.filter((kind) => KINDS[kind]!.some((tag) => club.tags.includes(tag)));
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
export function findClubs(clubs: SearchableClub[], term: string, kind: string) {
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
