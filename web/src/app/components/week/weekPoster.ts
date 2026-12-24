import { shortName } from "../../utils/api/organizations";
import { inLanes } from "../../utils/lanes";
import { belongsTo, endOf, hasHours, type Session, startOf } from "../../utils/session";
import { dayKey, minutesOn } from "../../utils/days";
import { weekday } from "../calendar/DayNumber";

/** Paper, text, and the blocks. */
export const WEEK_INKS = [
  ["#e4dac4", "#16171a", ["#c41230", "#043673", "#007bc0", "#fdb515", "#1f4c4c", "#ef9aa0"]],
  ["#043673", "#fdb515", ["#fdb515", "#ef3a47", "#e4dac4", "#5aa9dd", "#ef9aa0", "#ffffff"]],
  ["#c41230", "#f3ead2", ["#f3ead2", "#fdb515", "#16171a", "#ef9aa0", "#043673", "#ffffff"]],
  ["#fdb515", "#182c4b", ["#182c4b", "#c41230", "#ffffff", "#007bc0", "#1f4c4c", "#b80f2b"]],
  ["#16171a", "#ffffff", ["#fdb515", "#ef3a47", "#5aa9dd", "#ffffff", "#719f94", "#ef9aa0"]],
] as const;

export const WIDTH = 1080;
export const HEIGHT = 1350;
const MARGIN = 60;
const TOP = 286;
const BOTTOM = 1204;
/** Of letters, in pixels. */
const SMALLEST = 15;
/** In minutes, also for what has no end, as in the calendar. */
const SHORTEST = 30;

type Block = {
  start: number;
  end: number;
  /** "15-122", or the words of the name of a club. */
  name: string;
  /** Which of its colors: the same for all of a course or club. */
  ink: number;
  lane: number;
  lanes: number;
};
export type Week = { days: { name: string; blocks: Block[] }[]; from: number; to: number };

/** What the person goes to that week, without their own Google events and without help to drop in to. A weekend is only there with something on it. */
export function weekOf(days: Date[], sessions: Session[], withEvents: boolean): Week {
  const shown = sessions.filter(
    (session) =>
      session.going &&
      hasHours(session) &&
      (session.kind === "class" || (withEvents && session.kind === "event")),
  );
  const owners = [...new Set(shown.map(belongsTo))];
  const [sunday, ...others] = days;
  const drawn = [...others, sunday!]
    .map((day) => ({
      day,
      items: shown
        .filter((session) => dayKey(startOf(session)) === dayKey(day))
        .map((session) => {
          const start = minutesOn(day, startOf(session));
          const end = Math.max(start + SHORTEST, minutesOn(day, endOf(session)));
          return {
            start,
            end: Math.min(24 * 60, end),
            name: shortName(session.host),
            ink: owners.indexOf(belongsTo(session)),
          };
        }),
    }))
    .filter(({ day, items }) => (day.getDay() > 0 && day.getDay() < 6) || items.length > 0);
  const all = drawn.flatMap(({ items }) => items);
  return {
    days: drawn.map(({ day, items }) => ({
      name: weekday(day),
      blocks: inLanes(items).map(({ item, lane, lanes }) => ({ ...item, lane, lanes })),
    })),
    from: Math.floor(Math.min(9 * 60, ...all.map(({ start }) => start)) / 60) * 60,
    to: Math.ceil(Math.max(17 * 60, ...all.map(({ end }) => end)) / 60) * 60,
  };
}

const isLight = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return r! * 0.299 + g! * 0.587 + b! * 0.114 > 140;
};

/** The words in as few lines as fit. */
function linesOf(g: CanvasRenderingContext2D, words: string[], width: number) {
  const lines: string[] = [];
  for (const word of words) {
    const longer = lines.length > 0 && `${lines.at(-1)} ${word}`;
    if (longer && g.measureText(longer).width <= width) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

type Options = { title: string; ink: number; names: boolean; font: string };

/** Draws a week as a poster of WIDTH by HEIGHT, in flat ink. */
export function drawWeek(g: CanvasRenderingContext2D, week: Week, options: Options) {
  const { title, ink, names, font } = options;
  const [paper, text, colors] = WEEK_INKS[ink]!;
  const setFont = (weight: number, size: number, stretch: CanvasFontStretch) => {
    g.font = `${weight} ${size}px ${font}`;
    // Safari does not know it, and gets the normal width.
    g.fontStretch = stretch;
  };
  const inside = WIDTH - 2 * MARGIN;

  g.fillStyle = paper;
  g.fillRect(0, 0, WIDTH, HEIGHT);
  g.fillStyle = text;
  g.letterSpacing = "-6px";
  setFont(800, 178, "semi-condensed");
  const size = Math.min(230, (178 * (inside + 6)) / g.measureText(title).width);
  setFont(800, size, "semi-condensed");
  g.fillText(title, MARGIN - 6, 216);
  g.letterSpacing = "0px";

  const column = inside / week.days.length;
  const y = (minutes: number) =>
    TOP + ((minutes - week.from) / (week.to - week.from)) * (BOTTOM - TOP);
  week.days.forEach(({ name, blocks }, i) => {
    const left = MARGIN + i * column;
    g.fillStyle = text;
    g.globalAlpha = 0.28;
    g.fillRect(left, TOP, 2, BOTTOM - TOP);
    g.globalAlpha = 1;
    setFont(700, 40, "condensed");
    g.fillText(name, left, 1262);

    for (const block of blocks) {
      const share = (column - 8) / block.lanes;
      const [x, top] = [left + block.lane * share, y(block.start)];
      const width = share - (block.lanes > 1 ? 4 : 0);
      const height = y(block.end) - top - 4;
      const color = colors[block.ink % colors.length]!;
      g.fillStyle = color;
      g.fillRect(x, top, width, height);
      if (!names) continue;

      g.fillStyle = isLight(color) ? "#16171a" : "#ffffff";
      const words = block.name.split(" ");
      const largest = Math.min(46, height - 10);
      setFont(700, largest, "condensed");
      const widest = Math.max(...words.map((word) => g.measureText(word).width));
      let letters = Math.min(largest, (largest * (width - 20)) / widest);
      const fitted = () => {
        setFont(700, letters, "condensed");
        return linesOf(g, words, width - 20);
      };
      // A long name gets smaller until all of it is there.
      let lines = fitted();
      while (lines.length * letters * 0.98 > height - 8 && letters > SMALLEST) {
        letters *= 0.92;
        lines = fitted();
      }
      const room = Math.max(1, Math.floor((height - 8) / (letters * 0.98)));
      lines
        .slice(0, room)
        .forEach((line, row) =>
          g.fillText(line, x + 11, top + letters * 0.78 + 11 + row * letters * 0.98),
        );
    }
  });

  g.fillStyle = text;
  setFont(600, 26, "semi-condensed");
  g.textAlign = "right";
  g.fillText("cmucal.com", WIDTH - MARGIN, 1308);
  g.textAlign = "left";
}
