import { findOrgs, toOption } from "../utils/orgSearch";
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

/** What the tags of a club are called in the filters, and the others as they are. */
export const namesOf = (tags: string[]) => [
  ...new Set(tags.map((tag) => NAMES.find((name) => KINDS[name].includes(tag)) ?? tag)),
];

/** What clubs of every kind say of themselves. */
const VAGUE = new Set([
  "Social",
  "Educational",
  "Professional",
  "Professional/Academic",
  "Grad-focused",
  "General Interest",
  "Diversity",
  "Signature Event/Tradition",
]);
const SIMILAR = 3;
/** Of what two clubs say, how much is the same at least. */
const ENOUGH = 0.4;

/** The clubs that have the most tags in common with this one, where a rare tag counts more. Of those that are as close, first the ones that meet soon, which are in front in `clubs`. */
export function similarTo(id: number, clubs: ClubListing[]) {
  const own = clubs.find((club) => club.id === id)?.tags ?? [];
  const weightOf = (tags: string[]) =>
    tags
      .map((tag) => Math.log(clubs.length / clubs.filter((club) => club.tags.includes(tag)).length))
      .reduce((sum, weight) => sum + weight, 0);
  return clubs
    .filter(
      (club) => club.id !== id && club.tags.some((tag) => own.includes(tag) && !VAGUE.has(tag)),
    )
    .map((club) => {
      const shared = club.tags.filter((tag) => own.includes(tag));
      const all = [...new Set([...own, ...club.tags])];
      return { club, likeness: weightOf(shared) / weightOf(all) };
    })
    .filter(({ likeness }) => likeness >= ENOUGH)
    .sort((a, b) => b.likeness - a.likeness)
    .slice(0, SIMILAR)
    .map(({ club }) => club);
}

/** Always the same number for a text, and another one for each. */
function hash(text: string) {
  let value = 2166136261;
  for (const letter of text) value = Math.imul(value ^ letter.codePointAt(0)!, 16777619);
  // Texts that only differ at their end are far apart too.
  value = Math.imul(value ^ (value >>> 15), 2246822507);
  return (value ^ (value >>> 13)) >>> 0;
}

/** Some clubs to begin with: those with something coming first, in turn of each kind. Everyone has others, and the same ones every time. */
export function suggestClubs(clubs: ClubListing[], person: string, count: number) {
  const order = (what: string | number) => hash(`${person}/${what}`);
  const left = [...clubs].sort((a, b) => order(a.id) - order(b.id));
  const kindsOf = ({ tags }: ClubListing) =>
    NAMES.filter((kind) => KINDS[kind].some((tag) => tags.includes(tag)));
  // Some are of no kind.
  const kinds = [...NAMES, ""].sort((a, b) => order(a) - order(b));
  const found: ClubListing[] = [];
  for (const isWanted of [({ next }: ClubListing) => !!next, () => true]) {
    let before = -1;
    while (found.length < count && before < found.length) {
      before = found.length;
      for (const kind of kinds) {
        const at = left.findIndex(
          (club) =>
            isWanted(club) &&
            (kind ? kindsOf(club).includes(kind as KindName) : kindsOf(club).length === 0),
        );
        if (at >= 0 && found.length < count) found.push(...left.splice(at, 1));
      }
    }
  }
  return found;
}

// Case, accents and punctuation do not matter: "mens" finds "Men's".
const wordsOf = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/[\p{M}'\u2019]/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

// With a space before every word, to find the start of one.
const toKey = (words: string[]) => words.map((word) => ` ${word}`).join("");

type SearchableClub = {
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
  const found = ranked.flat();
  if (found.length > 0 || words.length === 0) return found;
  // With a typo, what comes close.
  const ofKind = clubs.filter(({ kinds }) => !kind || kinds.includes(kind)).map(({ club }) => club);
  const close = findOrgs(
    ofKind.map(({ id, name }) => toOption(id, name)),
    term,
    Infinity,
  );
  return close.map(({ id }) => ofKind.find((club) => club.id === id)!);
}
