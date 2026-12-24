/** Distinct on white and on the dark surface. Text never sits directly on them: blocks use a tint. */
const PALETTE = [
  "#e5484d",
  "#2f9e6e",
  "#8e4ec6",
  "#3b82d6",
  "#e07b1a",
  "#0f9bb0",
  "#d6409f",
  "#7c8a1e",
] as const;

/** Added from an org that is not in the schedule. */
export const NO_ORG_COLOR = "#7e7e7e";

/** One color for each org in the schedule. It depends on the org, so most keep theirs when another is removed, and repeats only after all eight are used. */
export function assignOrgColors(orgIds: number[]): Map<number, string> {
  const colors = new Map<number, string>();
  let free: string[] = [];
  for (const id of orgIds) {
    if (free.length === 0) free = [...PALETTE];
    const wanted = id % PALETTE.length;
    const color =
      PALETTE.map((_, step) => PALETTE[(wanted + step) % PALETTE.length]!).find((c) =>
        free.includes(c),
      ) ?? NO_ORG_COLOR;
    free = free.filter((c) => c !== color);
    colors.set(id, color);
  }
  return colors;
}
