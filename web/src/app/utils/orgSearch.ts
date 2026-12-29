import { withoutAccents } from "./helpers";

export type OrgOption = {
  id: number;
  name: string;
  description?: string | null;
  /** The name and description as they are searched. */
  nameKey: string;
  descriptionKey: string;
};

const RESULTS = 8;

// "15-122", "15 122" and "15122" are the same course.
const toKey = (text: string) =>
  withoutAccents(text)
    .toLowerCase()
    .replaceAll(/\b(\d\d)[- ](?=\d)/g, "$1")
    .replaceAll(/[^a-z0-9 ]/g, "");

export const toOption = (id: number, name: string, description?: string | null): OrgOption => ({
  id,
  name,
  description,
  nameKey: toKey(name),
  descriptionKey: toKey(description ?? ""),
});

// "Physics 1" is called "Physics I".
const NUMERALS = [
  ["1", "i"],
  ["2", "ii"],
  ["3", "iii"],
  ["4", "iv"],
];

/** Tests for a word of the query: where it starts a word, and where it is anywhere. A numeral has to be a word of its own. */
function testsFor(word: string) {
  const numeral = NUMERALS.find((same) => same.includes(word));
  if (!numeral) {
    return {
      starts: (key: string) => ` ${key}`.includes(` ${word}`),
      isIn: (key: string) => key.includes(word),
    };
  }
  const isWord = (key: string) => numeral.some((same) => ` ${key} `.includes(` ${same} `));
  return { starts: isWord, isIn: isWord };
}

/** The best matches first: the start of the number or title, the start of words, inside words, then the description. With a typo, what comes close. */
export function findOrgs<T extends OrgOption>(options: T[], query: string, limit = RESULTS): T[] {
  const key = toKey(query).trim();
  if (!key) return [];
  const words = key.split(/ +/).map(testsFor);

  const rank = ({ nameKey, descriptionKey }: OrgOption) => {
    if (nameKey.startsWith(key) || nameKey.replace(/^\d{5} /, "").startsWith(key)) return 0;
    if (words.every(({ starts }) => starts(nameKey))) return 1;
    if (words.every(({ isIn }) => isIn(nameKey))) return 2;
    if (words.every(({ isIn }) => isIn(`${nameKey} ${descriptionKey}`))) return 3;
    return 4;
  };

  const ranked: T[][] = [[], [], [], []];
  for (const option of options) ranked[rank(option)]?.push(option);
  const found = ranked.flat();
  return (found.length > 0 ? found : findClose(options, key)).slice(0, limit);
}

/** Letters to change, add or leave out to make `word` the start of `text`. */
function typosIn(word: string, text: string) {
  let row = Array.from({ length: word.length + 1 }, (_, i) => i);
  let fewest = row[word.length]!;
  for (const letter of text.slice(0, word.length + 2)) {
    const next = [row[0]! + 1];
    for (let i = 1; i <= word.length; i++) {
      const change = row[i - 1]! + (word[i - 1] === letter ? 0 : 1);
      next.push(Math.min(change, row[i]! + 1, next[i - 1]! + 1));
    }
    row = next;
    fewest = Math.min(fewest, row[word.length]!);
  }
  return fewest;
}

/** "boardgames", and "imperitive". Short words have too many others close to them. */
function findClose<T extends OrgOption>(options: T[], key: string): T[] {
  const joined = key.replaceAll(" ", "");
  if (joined.length < 5 || /^\d+$/.test(joined)) return [];
  const words = key.split(/ +/);
  const allowed = (word: string) => (word.length < 5 ? 0 : word.length < 9 ? 1 : 2);
  const typos = ({ nameKey }: OrgOption) => {
    const joinedName = nameKey.replaceAll(" ", "");
    if (joinedName.includes(joined) || typosIn(joined, joinedName) < 2) return 0;
    const names = nameKey.split(" ");
    let sum = 0;
    for (const word of words) {
      const fewest = Math.min(...names.map((name) => typosIn(word, name)));
      if (fewest > allowed(word)) return Infinity;
      sum += fewest;
    }
    return sum;
  };
  return options
    .map((option) => ({ option, typos: typos(option) }))
    .filter((close) => close.typos < Infinity)
    .sort((a, b) => a.typos - b.typos)
    .map(({ option }) => option);
}
