import { instantOf } from "../../utils/clock";
import { sunOver } from "../../utils/sky";

/** Paper, the large words, other text, the sun or moon and lit windows, and the buildings. */
export type Inks = readonly [string, string, string, string, string];

const SKIES = {
  night: ["#182c4b", "#f3ead2", "#f3ead2", "#fdb515", "#007bc0"],
  dawn: ["#ef9aa0", "#182c4b", "#182c4b", "#fdb515", "#f3ead2"],
  gold: ["#fdb515", "#c41230", "#182c4b", "#f3ead2", "#182c4b"],
  dusk: ["#c41230", "#f3ead2", "#f3ead2", "#fdb515", "#182c4b"],
} satisfies Record<string, Inks>;
/** By day, each day of the week has its own, from Sunday on. */
const DAYS: Inks[] = [
  ["#f3ead2", "#043673", "#043673", "#ef3a47", "#fdb515"],
  ["#e4dac4", "#16171a", "#16171a", "#fdb515", "#c41230"],
  ["#007bc0", "#f3ead2", "#f3ead2", "#fdb515", "#182c4b"],
  ["#719f94", "#182c4b", "#182c4b", "#f3ead2", "#c41230"],
  ["#e4dac4", "#043673", "#043673", "#ef3a47", "#fdb515"],
  ["#1f4c4c", "#e4dac4", "#e4dac4", "#fdb515", "#ef3a47"],
  ["#ef3a47", "#f3ead2", "#f3ead2", "#fdb515", "#043673"],
];

export const sunAt = (time: Date) => sunOver(new Date(instantOf(time))).height;

/** By how high the sun is, and whether it still rises. */
export function skyOf(now: Date): keyof typeof SKIES | "day" {
  const height = sunAt(now);
  const isRising = sunAt(new Date(now.getTime() + 600_000)) > height;
  if (height < -6) return "night";
  if (isRising) return height < 7 ? "dawn" : "day";
  return height < -0.5 ? "dusk" : height < 9 ? "gold" : "day";
}

/** Of a day of the week, without an hour. */
export const inksOfDay = (day: Date) => DAYS[day.getDay()]!;

export function inksAt(now: Date) {
  const sky = skyOf(now);
  return sky === "day" ? inksOfDay(now) : SKIES[sky];
}

/** For the styles of what is drawn in them. */
export const paperStyle = ([paper, time, text, light, building]: Inks) => ({
  "--paper": paper,
  "--time": time,
  "--text": text,
  "--light": light,
  "--building": building,
});
