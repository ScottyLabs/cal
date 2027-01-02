import type { CSSProperties } from "react";
import { inBrowser } from "./kept";

/** None is red, which is the color of CMU Cal: now, today, and what needs a look. */
export const PALETTE = [
  "#0077ba",
  "#007f82",
  "#e0a100",
  "#00803d",
  "#4b5fa8",
  "#82407c",
  "#719f94",
  "#b5532a",
] as const;

/** Which of them look alike as a tint. */
const FAMILIES = ["blue", "green", "gold", "green", "blue", "plum", "green", "rust"];
const familyOf = (color: string) => FAMILIES[PALETTE.findIndex((one) => one === color)]!;
/** Of the buildings on the campus map, from the one with the most on. Two are too dark for a dark sheet. */
export const INKS = {
  light: ["#c41230", "#0077ba", "#fdb515", "#1f4c4c", "#e98a3a", "#043673", "#719f94", "#ef3a47"],
  dark: ["#d42a39", "#0077ba", "#fdb515", "#1d7a6c", "#e98a3a", "#7c8fe0", "#719f94", "#ef9aa0"],
} as const;

const partsOf = (color: string) =>
  [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) as [number, number, number];

/** How light it is to the eye, from 0 to 1. */
function lightOf(color: string) {
  const [red, green, blue] = partsOf(color).map((part) => {
    const share = part / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

/** From 1 for the same color to 21 for black on white. */
export function contrast(a: string, b: string) {
  const [dark, light] = [lightOf(a), lightOf(b)].sort((x, y) => x - y);
  return (light! + 0.05) / (dark! + 0.05);
}

const [READABLE, VISIBLE] = [4.5, 1.8];

/** Too light for white text on it, and for its own text on white. */
const isLight = (color: string) => contrast(color, "#ffffff") < READABLE;

/** The color of text on a color, as #rrggbb. */
export const textOn = (color: string) => (isLight(color) ? "#16171a" : "#ffffff");

const mix = (color: string, other: string, share: number) =>
  `#${partsOf(color)
    .map((part, i) => Math.round(part + (partsOf(other)[i]! - part) * share))
    .map((part) => part.toString(16).padStart(2, "0"))
    .join("")}`;

/** The color itself where it can be told from the paper, or else the nearest lighter or darker one that can, and that has readable text. */
export function onPaper(color: string, paper: string) {
  const toward = contrast(paper, "#ffffff") < READABLE ? "#000000" : "#ffffff";
  const steps = Array.from({ length: 21 }, (_, i) => mix(color, toward, i / 20));
  return steps.find(
    (step) => contrast(step, paper) >= VISIBLE && contrast(step, textOn(step)) >= READABLE,
  )!;
}

/** What is from the person's own calendar, or has no host. */
const NO_HOST_COLOR = "#5b5d66";

/** The color of a course or club that is not followed. */
export const colorOfHost = (id: number) => (id > 0 ? PALETTE[id % PALETTE.length]! : NO_HOST_COLOR);

type Colors = Map<number, string>;

/** Their colors, all different for the first eight. Each keeps the one it had before, or the one that everyone sees who does not follow it. Only where another looks like that already does it get one that looks different, or the first that is free. */
export function assignOrgColors(orgIds: number[], before: Colors = new Map()): Colors {
  const colors: Colors = new Map(
    orgIds.flatMap((id) => (before.has(id) ? [[id, before.get(id)!]] : [])),
  );
  for (const id of orgIds) {
    if (colors.has(id)) continue;
    const taken = new Set(colors.values());
    const alike = new Set([...taken].map(familyOf));
    const choice = [colorOfHost(id), ...PALETTE];
    const color =
      choice.find((one) => !alike.has(familyOf(one))) ?? choice.find((one) => !taken.has(one));
    colors.set(id, color ?? choice[0]!);
  }
  return new Map(orgIds.map((id) => [id, colors.get(id)!]));
}

const COLORS = "colors";

/** The colors that this browser gave out before, without those that are gone. */
export const savedColors = () => {
  const saved = JSON.parse(inBrowser.get(COLORS) ?? "[]") as [number, string][];
  return new Map(saved.filter(([, color]) => PALETTE.some((one) => one === color)));
};

export const saveColors = (colors: Colors) => inBrowser.set(COLORS, JSON.stringify([...colors]));

/** Sets the color for `host-tint`, `host-full` and `host-number` of globals.css. */
export const hostStyle = (color: string) =>
  ({
    "--host": color,
    "--on-host": textOn(color),
    "--number-of": isLight(color) ? "var(--number-light)" : "var(--number)",
  }) as CSSProperties;

const triple = (color: string) => partsOf(color).join(" ");

/** A part of a page on the color of a host, as on the paper of a poster: what is in it, buttons too, is drawn for that color. */
export function coverStyle(color: string) {
  const text = textOn(color);
  return {
    ...hostStyle(color),
    "--surface": triple(color),
    "--ink": triple(text),
    "--muted": triple(text),
    "--faint": triple(text),
  } as CSSProperties;
}
