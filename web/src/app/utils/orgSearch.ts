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
  text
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

/** The best matches first: the start of the number or title, the start of words, inside words, then the description. */
export function findOrgs(options: OrgOption[], query: string, limit = RESULTS): OrgOption[] {
  const key = toKey(query).trim();
  if (!key) return [];
  const words = key.split(/ +/);

  const rank = ({ nameKey, descriptionKey }: OrgOption) => {
    if (nameKey.startsWith(key) || nameKey.replace(/^\d{5} /, "").startsWith(key)) return 0;
    if (words.every((word) => ` ${nameKey}`.includes(` ${word}`))) return 1;
    if (words.every((word) => nameKey.includes(word))) return 2;
    if (words.every((word) => `${nameKey} ${descriptionKey}`.includes(word))) return 3;
    return 4;
  };

  const ranked: OrgOption[][] = [[], [], [], []];
  for (const option of options) ranked[rank(option)]?.push(option);
  return ranked.flat().slice(0, limit);
}
