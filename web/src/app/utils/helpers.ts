/** `items` in groups of the same key, both in their original order. */
export function groupBy<T>(items: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return [...groups.values()];
}

/** Always the same number for a text, and another one for each. */
export function hash(text: string) {
  let value = 2166136261;
  for (const letter of text) value = Math.imul(value ^ letter.codePointAt(0)!, 16777619);
  // Texts that only differ at their end are far apart too.
  value = Math.imul(value ^ (value >>> 15), 2246822507);
  return (value ^ (value >>> 13)) >>> 0;
}

/** Without accents, so that "cafe" finds "Caf\u00e9". */
export const withoutAccents = (text: string) => text.normalize("NFD").replaceAll(/\p{M}/gu, "");

/** The words to search in. Case, accents and punctuation do not matter: "mens" finds "Men's". */
export const wordsOf = (text: string) =>
  withoutAccents(text)
    .replaceAll(/['\u2019]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
