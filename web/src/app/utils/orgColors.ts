import type { CSSProperties } from "react";

const PALETTE = [
  "#0077ba",
  "#007f82",
  "#e0a100",
  "#00803d",
  "#4b5fa8",
  "#d42a39",
  "#719f94",
  "#941120",
] as const;
/** White text on these would be hard to read. */
const LIGHT = new Set<string>(["#e0a100", "#719f94"]);

/** What is from the person's own calendar, or has no host. */
export const NO_HOST_COLOR = "#5b5d66";

/** The color of a course or club that is not followed. */
export const colorOfHost = (id: number) => (id > 0 ? PALETTE[id % PALETTE.length]! : NO_HOST_COLOR);

/** Their colors, all different for the first eight. Each depends on its host, so most keep theirs when another is removed. */
export function assignOrgColors(orgIds: number[]): Map<number, string> {
  const colors = new Map<number, string>();
  let free: string[] = [];
  for (const id of orgIds) {
    if (free.length === 0) free = [...PALETTE];
    const wanted = id % PALETTE.length;
    const color = PALETTE.map((_, step) => PALETTE[(wanted + step) % PALETTE.length]!).find((c) =>
      free.includes(c),
    )!;
    free = free.filter((c) => c !== color);
    colors.set(id, color);
  }
  return colors;
}

/** Sets the color for `host-tint`, `host-full` and `host-number` of globals.css. */
export const hostStyle = (color: string) =>
  ({ "--host": color, "--on-host": LIGHT.has(color) ? "#16171a" : "#ffffff" }) as CSSProperties;
