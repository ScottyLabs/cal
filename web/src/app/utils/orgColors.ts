import type { CSSProperties } from "react";

export const PALETTE = [
  "#0077ba",
  "#007f82",
  "#e0a100",
  "#00803d",
  "#4b5fa8",
  "#d42a39",
  "#719f94",
  "#941120",
] as const;
/** Too light for white text on them, and for their own text on white. */
const LIGHT = new Set<string>(["#e0a100", "#719f94"]);

/** What is from the person's own calendar, or has no host. */
const NO_HOST_COLOR = "#5b5d66";

/** The color of a course or club that is not followed. */
export const colorOfHost = (id: number) => (id > 0 ? PALETTE[id % PALETTE.length]! : NO_HOST_COLOR);

type Colors = Map<number, string>;

/** Their colors, all different for the first eight. Each keeps the one it had before, or the one that everyone sees who does not follow it. Only where another has that already does it get the first that is free. */
export function assignOrgColors(orgIds: number[], before: Colors = new Map()): Colors {
  const colors: Colors = new Map(
    orgIds.flatMap((id) => (before.has(id) ? [[id, before.get(id)!]] : [])),
  );
  for (const id of orgIds) {
    if (colors.has(id)) continue;
    const taken = new Set(colors.values());
    const own = colorOfHost(id);
    colors.set(id, taken.has(own) ? (PALETTE.find((color) => !taken.has(color)) ?? own) : own);
  }
  return new Map(orgIds.map((id) => [id, colors.get(id)!]));
}

const COLORS = "colors";

/** The colors that this browser gave out before. */
export const savedColors = () =>
  new Map(JSON.parse(localStorage.getItem(COLORS) ?? "[]") as [number, string][]);

export const saveColors = (colors: Colors) =>
  localStorage.setItem(COLORS, JSON.stringify([...colors]));

/** Sets the color for `host-tint`, `host-full` and `host-number` of globals.css. */
export const hostStyle = (color: string) =>
  ({
    "--host": color,
    "--on-host": LIGHT.has(color) ? "#16171a" : "#ffffff",
    "--number-of": LIGHT.has(color) ? "var(--number-light)" : "var(--number)",
  }) as CSSProperties;
