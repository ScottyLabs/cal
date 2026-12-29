import { hash } from "../utils/helpers";
import { type Findable, search, toFindable } from "../utils/search";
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

/** For a club that says itself what it is, the tag of each kind. */
export const TAG_OF = Object.fromEntries(NAMES.map((name) => [name, KINDS[name][0]!])) as Record<
  KindName,
  string
>;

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

/** `words`: those of all it says about itself, of which the list has the first sentence. */
export const toFindableClub = (club: ClubListing, words = "") =>
  toFindable(club, club.name, [
    namesOf(club.tags).concat(club.tags).join(" "),
    `${club.about ?? ""} ${words}`,
  ]);

const isOf = (kind: Kind) => (club: ClubListing) =>
  !kind || KINDS[kind].some((tag) => club.tags.includes(tag));

/** The clubs of a kind that match, or all of them without a term. */
export function findClubs(clubs: Findable<ClubListing>[], term: string, kind: Kind) {
  const ofKind = clubs.filter(({ item }) => isOf(kind)(item));
  return term.trim() ? search(ofKind, term) : ofKind.map(({ item }) => item);
}
