import { wordsOf } from "./helpers";

const KINDS = /^(lec|lectures?|rec|recitations?|sec|sections?|oh|office|hours|final|exam)$/;

/** "21-127 R" and "15-122 lec 2, M" are a course and its sections, which are only said there. */
export function inCourse(term: string) {
  const [, number, rest = ""] = /^\s*(\d\d[- ]?\d{3})\s+(.+)$/.exec(term.toLowerCase()) ?? [];
  const words = rest.split(/[\s,]+/).filter(Boolean);
  if (!number || !words.every((word) => KINDS.test(word) || /^(\d|[a-z]{1,2}\d?)$/.test(word))) {
    return { term, sections: [] };
  }
  const names = words.filter((word) => !KINDS.test(word));
  return {
    term: number,
    sections: names.map((name) => (/^\d$/.test(name) ? `Lec ${name}` : name.toUpperCase())),
  };
}

/** Something that can be found, with its texts as they are searched. */
export type Findable<T> = {
  item: T;
  /** Of a course: "15122". */
  number?: string;
  /** Its words, and each with all that follow it as one: " boardgameclub gameclub club". So "boardgame" is the start of one. */
  names: string[];
  joined: string;
  /** The words of its other texts. The first ones say more about it. */
  more: string[];
  size: number;
};

// "15-122", "15 122" and "15122" are the same course.
const toWords = (text: string) => wordsOf(text.replaceAll(/\b(\d\d)[- ](?=\d{1,3}\b)/g, "$1"));

const joinedFrom = (words: string[]) => words.map((_, i) => words.slice(i).join(""));

/** `more`: its other texts, those that say most about it first. `size`: of two that match as well, the larger one is first. */
export function toFindable<T>(item: T, name: string, more: string[] = [], size = 0): Findable<T> {
  const names = toWords(name);
  return {
    item,
    number: /^\d{5}$/.test(names[0] ?? "") ? names[0] : undefined,
    names,
    joined: ` ${joinedFrom(names).join(" ")}`,
    more: more.map((text) => ` ${toWords(text).join(" ")} `),
    size,
  };
}

// "Physics 1" is called "Physics I".
const NUMERALS = [
  ["1", "i"],
  ["2", "ii"],
  ["3", "iii"],
  ["4", "iv"],
];

/** "122" of "15122". */
const endOf = (number?: string) => (/^\d{5}$/.test(number ?? "") ? number!.slice(2) : undefined);

/** Whether a word of the term is a word, or starts one. A numeral has to be one, and `isEnd` is for "122", which is what people call 15-122. */
function testOf(word: string, isEnd: boolean) {
  const same = NUMERALS.find((numeral) => numeral.includes(word));
  const isIn = same
    ? (text: string) => same.some((numeral) => text.includes(` ${numeral} `))
    : (text: string) => text.includes(` ${word}`);
  const isWord = ({ names }: Findable<unknown>) =>
    names.some((name) => name === word || same?.includes(name) || (isEnd && endOf(name) === word));
  return {
    isIn,
    isWord,
    inName: (found: Findable<unknown>) => isWord(found) || (!same && isIn(found.joined)),
  };
}

/** From here on a word is not in the name. */
const BESIDE = 5;

/** How well it matches, from 0 for the best: the number, whole words of the name, the start of words, then the other texts. What begins the name is before what is further on. */
function rankOf<T>(found: Findable<T>, words: string[], tests: ReturnType<typeof testOf>[]) {
  const { number, names, joined, more } = found;
  if (words.length === 1 && endOf(number) === words[0] && tests[0]!.isWord(found)) return 0;
  const inName = tests.map(({ inName }) => inName(found));
  if (!inName.includes(false)) {
    const start = words.join("");
    const isStart =
      joined.startsWith(` ${start}`) || (number && names.slice(1).join("").startsWith(start));
    return (tests.every(({ isWord }) => isWord(found)) ? 1 : 3) + (isStart ? 0 : 1);
  }
  const last = Math.max(
    ...tests.map(({ isIn }, i) => (inName[i] ? 0 : more.findIndex(isIn) + 1 || Infinity)),
  );
  return BESIDE - 1 + last;
}

/** Letters to change, add, leave out or swap to make `word` the start of `text`. */
function typosIn(word: string, text: string) {
  let before: number[] = [];
  let row = Array.from({ length: word.length + 1 }, (_, i) => i);
  let fewest = row[word.length]!;
  for (let at = 0; at < Math.min(text.length, word.length + 2); at++) {
    const next = [row[0]! + 1];
    for (let i = 1; i <= word.length; i++) {
      const change = row[i - 1]! + (word[i - 1] === text[at] ? 0 : 1);
      const isSwap = at > 0 && word[i - 1] === text[at - 1] && word[i - 2] === text[at];
      const swap = isSwap ? before[i - 2]! + 1 : Infinity;
      next.push(Math.min(change, swap, row[i]! + 1, next[i - 1]! + 1));
    }
    [before, row] = [row, next];
    fewest = Math.min(fewest, row[word.length]!);
  }
  return fewest;
}

/** Short words have too many others close to them. */
const allowedIn = (word: string) => (word.length < 5 ? 0 : word.length < 9 ? 1 : 2);

/** Those whose name comes close: "imperitive", "concpets" and "acapella". */
function close<T>(list: Findable<T>[], words: string[]) {
  const whole = words.join("");
  if (whole.length < 5 || /^\d+$/.test(whole)) return [];
  const typos = ({ names }: Findable<T>) => {
    const asOne = Math.min(...joinedFrom(names).map((from) => typosIn(whole, from)));
    if (asOne <= allowedIn(whole)) return asOne;
    if (words.length === 1) return Infinity;
    let sum = 0;
    for (const word of words) {
      const fewest = Math.min(...names.map((name) => typosIn(word, name)));
      if (fewest > allowedIn(word)) return Infinity;
      sum += fewest;
    }
    return sum;
  };
  return list
    .map((found) => ({ found, typos: typos(found) }))
    .filter((one) => one.typos < Infinity)
    .sort((a, b) => a.typos - b.typos || b.found.size - a.found.size)
    .map(({ found }) => found);
}

/** Hardly another word is one letter away from so long a one. */
const LONG = 8;

/** `isNamed`: by its name, and not only by its other texts. */
type Found<T> = { item: T; isNamed: boolean };

/** What matches in each of these lists, the best first. Where nothing does in any of them, what comes close, and for a long word also when it is only in the text of something. `isExact`: without what only comes close. */
export function findAll<L extends Findable<unknown>[][]>(
  lists: [...L],
  term: string,
  isExact = false,
) {
  const words = toWords(term);
  // "15-1" is on the way to 15-122, and not 69-151.
  const typed = term.trim().split(/\s+/);
  const tests = words.map((word) => testOf(word, word.length === 3 && typed.includes(word)));
  const ranked = lists.map((list) =>
    words.length === 0
      ? []
      : list
          .map((found) => ({ found, rank: rankOf(found, words, tests) }))
          .filter(({ rank }) => rank < Infinity)
          .sort((a, b) => a.rank - b.rank || b.found.size - a.found.size),
  );
  const isNothing = ranked.every((found) => found.length === 0);
  const isLong = words.join("").length >= LONG;
  return ranked.map((best, i) => {
    const found = best.map(({ found: { item }, rank }) => ({ item, isNamed: rank < BESIDE }));
    const isBeside = isLong && best[0] && best[0].rank >= BESIDE;
    if (isExact || (!isNothing && !isBeside)) return found;
    const more = close(lists[i], words).filter((one) => !best.some((other) => other.found === one));
    return [...found, ...more.map(({ item }) => ({ item, isNamed: true }))];
  }) as { [K in keyof L]: Found<L[K][number]["item"]>[] };
}

/** Only what it is. */
export const searchAll = <L extends Findable<unknown>[][]>(lists: [...L], term: string) =>
  findAll(lists, term).map((found) => found.map(({ item }) => item)) as {
    [K in keyof L]: L[K][number]["item"][];
  };

/** The same in one list. */
export const search = <T>(list: Findable<T>[], term: string) => searchAll([list], term)[0];
