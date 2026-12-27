import { shortName } from "../../utils/api/organizations";
import { formatMinutes } from "../../utils/dateService";
import { groupBy } from "../../utils/helpers";
import { inLanes } from "../../utils/lanes";
import { belongsTo, endOf, hasHours, type Session, startOf } from "../../utils/session";
import { dayKey, minutesOn } from "../../utils/days";
import { placeOf, placeText } from "../../utils/places";
import { buildingOf } from "../skyline/buildings";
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
/** Of the hours. */
const TOP = 268;
/** How high the buildings along the lower edge are. */
const TALL = 118;
const LINE = 40;
/** Of letters, in pixels. */
const SMALLEST = 15;
/** In minutes, also for what has no end, as in the calendar. */
const SHORTEST = 30;

type Block = {
  start: number;
  end: number;
  /** "15-122", or the words of the name of a club. */
  name: string;
  /** "GHC 4401" */
  place: string;
  /** Which of its colors: the same for all of a course or club. */
  ink: number;
  lane: number;
  lanes: number;
};
export type Week = {
  days: { name: string; blocks: Block[] }[];
  from: number;
  to: number;
  /** The courses in full: ["15-122", "Principles of Imperative Computation"]. */
  courses: { number: string; name: string; ink: number }[];
  /** Each building the person is in that week, with a room in it, and for how many minutes. */
  buildings: { place: string; ink: number; minutes: number }[];
};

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
            place: placeText(session.location),
            ink: owners.indexOf(belongsTo(session)),
          };
        }),
    }))
    .filter(({ day, items }) => (day.getDay() > 0 && day.getDay() < 6) || items.length > 0);
  const all = drawn.flatMap(({ items }) => items);
  const courses = groupBy(
    shown.filter(({ host }) => shortName(host) !== host),
    ({ host }) => host,
  ).map(([first]) => {
    const number = shortName(first!.host);
    const name = first!.host.slice(number.length + 1);
    return { number, name, ink: owners.indexOf(belongsTo(first!)) };
  });
  const buildings = groupBy(
    all.filter(({ place }) => placeOf(place).building),
    ({ place }) => placeOf(place).building!,
  )
    .map((group) => ({
      place: group[0]!.place,
      ink: group[0]!.ink,
      minutes: group.reduce((sum, { start, end }) => sum + end - start, 0),
    }))
    .sort((a, b) => b.minutes - a.minutes);
  return {
    courses,
    buildings,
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

/** How much a poster says. */
export type Detail = "all" | "numbers" | "none";
type Options = {
  /** "Spring 2027" */
  title: string;
  /** Of the person, when it is to be there. */
  name?: string;
  ink: number;
  detail: Detail;
  font: string;
};

/** Draws a week as a poster of WIDTH by HEIGHT, in flat ink. */
export function drawWeek(g: CanvasRenderingContext2D, week: Week, options: Options) {
  const { title, name, ink, detail, font } = options;
  const [paper, text, colors] = WEEK_INKS[ink]!;
  const colorOf = (index: number) => colors[index % colors.length]!;
  const setFont = (weight: number, size: number, stretch: CanvasFontStretch) => {
    g.font = `${weight} ${size}px ${font}`;
    // Safari does not know it, and gets the normal width.
    g.fontStretch = stretch;
  };
  const inside = WIDTH - 2 * MARGIN;

  g.fillStyle = paper;
  g.fillRect(0, 0, WIDTH, HEIGHT);
  g.fillStyle = text;
  g.textAlign = "left";

  // The name as wide as the poster, and the semester above it.
  const headline = name ?? title;
  g.letterSpacing = "-6px";
  setFont(800, 178, "semi-condensed");
  const size = Math.min(name ? 176 : 230, (178 * (inside + 6)) / g.measureText(headline).width);
  setFont(800, size, "semi-condensed");
  g.fillText(headline, MARGIN - 5, name ? 226 : 214);
  g.letterSpacing = "0px";
  setFont(600, 27, "semi-condensed");
  if (name) g.fillText(title, MARGIN, 74);
  g.textAlign = "right";
  g.fillText("cmucal.com", WIDTH - MARGIN, name ? 74 : 62);
  g.textAlign = "left";

  // From the lower edge up: where, then what, then the days, and the hours get the rest.
  const isFull = detail === "all";
  const standing = isFull ? week.buildings : [];
  const rows = isFull ? Math.ceil(week.courses.length / 2) : 0;
  const list = HEIGHT - (standing.length > 0 ? TALL + 34 : 62) - rows * LINE;
  const bottom = list - (rows > 0 ? 92 : 24);

  const column = inside / week.days.length;
  const y = (minutes: number) =>
    TOP + ((minutes - week.from) / (week.to - week.from)) * (bottom - TOP);
  week.days.forEach(({ name: day, blocks }, i) => {
    const left = MARGIN + i * column;
    g.fillStyle = text;
    g.globalAlpha = 0.28;
    g.fillRect(left, TOP, 2, bottom - TOP);
    g.globalAlpha = 1;
    setFont(700, 36, "condensed");
    g.fillText(day, left, bottom + 40);
    for (const block of blocks) {
      const share = (column - 8) / block.lanes;
      const [x, top] = [left + block.lane * share, y(block.start)];
      const width = share - (block.lanes > 1 ? 4 : 0);
      const height = y(block.end) - top - 4;
      const color = colorOf(block.ink);
      g.fillStyle = color;
      g.fillRect(x, top, width, height);
      if (detail !== "none") {
        g.fillStyle = isLight(color) ? "#16171a" : "#ffffff";
        drawText(g, block, { x, top, width, height }, isFull, setFont);
      }
    }
  });

  week.courses.slice(0, rows * 2).forEach(({ number, name: course, ink: index }, i) => {
    const half = inside / 2;
    const [x, line] = [MARGIN + (i % 2) * half, list + Math.floor(i / 2) * LINE];
    setFont(700, 25, "condensed");
    const wide = 84;
    g.fillStyle = colorOf(index);
    g.fillRect(x, line, wide, 30);
    g.fillStyle = isLight(colorOf(index)) ? "#16171a" : "#ffffff";
    g.fillText(number, x + 8, line + 24);
    g.fillStyle = text;
    setFont(600, 23, "semi-condensed");
    g.fillText(shorten(g, course, half - wide - 34), x + wide + 12, line + 23);
  });

  // They stand on the edge of the poster, each as wide as the time spent in it.
  const total = standing.reduce((sum, { minutes }) => sum + minutes, 0);
  const gap = 26;
  const room = inside - gap * (standing.length - 1);
  let x = MARGIN;
  for (const { place, ink: index, minutes } of standing) {
    const width = Math.min(TALL * 3.4, Math.max(TALL * 0.55, (minutes / total) * room));
    if (x + width > WIDTH - MARGIN + 1) break;
    const { walls, windows } = buildingOf(place, (width / TALL) * 100);
    g.save();
    g.translate(x, HEIGHT - TALL);
    g.scale(TALL / 100, TALL / 100);
    g.fillStyle = colorOf(index);
    const [front, holes] = [new Path2D(walls), new Path2D(windows)];
    g.fill(front);
    g.fillStyle = paper;
    g.fill(holes);
    g.restore();
    x += width + gap;
  }
}

/** With three dots where it had to be cut. */
function shorten(g: CanvasRenderingContext2D, words: string, width: number) {
  if (g.measureText(words).width <= width) return words;
  let end = words.length;
  while (end > 1 && g.measureText(`${words.slice(0, end).trimEnd()}...`).width > width) end--;
  return `${words.slice(0, end).trimEnd()}...`;
}

type Box = { x: number; top: number; width: number; height: number };
type SetFont = (weight: number, size: number, stretch: CanvasFontStretch) => void;

/** The smaller text of a block. */
const NOTE = 17;

/** The name as large as it fits. The time and the place are beside it, or below it where a class is long. */
function drawText(
  g: CanvasRenderingContext2D,
  { name, place, start, end }: Block,
  { x, top, width, height }: Box,
  isFull: boolean,
  setFont: SetFont,
) {
  const right = x + width - 9;
  const setNote = () => setFont(600, NOTE, "semi-condensed");
  setNote();
  const wide = (text: string) => g.measureText(text).width;
  const time = formatMinutes(start, end).replaceAll(/ [AP]M/g, "");
  /** The place, or its building where that is all there is room for. */
  const notesIn = (room: number) =>
    [time, [place, placeOf(place).building ?? ""].find((text) => wide(text) <= room) ?? ""].filter(
      (text) => text && wide(text) <= room,
    );
  const isTall = height >= 100;
  const notes = isFull ? notesIn(isTall ? width - 20 : width * 0.46) : [];
  const beside = isTall ? 0 : Math.max(0, ...notes.map(wide));
  const inside = width - 20 - (beside > 0 ? beside + 8 : 0);
  const free = height - 10 - (isTall ? notes.length * (NOTE + 4) + 4 : 0);

  const words = name.split(" ");
  const largest = Math.min(46, free);
  setFont(700, largest, "condensed");
  const widest = Math.max(...words.map(wide));
  let letters = Math.min(largest, (largest * inside) / widest);
  const fitted = () => {
    setFont(700, letters, "condensed");
    return linesOf(g, words, inside);
  };
  // A long name gets smaller until all of it is there.
  let lines = fitted();
  while (lines.length * letters * 0.98 > free && letters > SMALLEST) {
    letters *= 0.92;
    lines = fitted();
  }
  const room = Math.max(1, Math.floor(free / (letters * 0.98)));
  const shown = lines.slice(0, room);
  shown.forEach((line, row) =>
    g.fillText(line, x + 10, top + letters * 0.78 + 9 + row * letters * 0.98),
  );

  setNote();
  if (isTall) {
    const below = top + 9 + shown.length * letters * 0.98 + NOTE;
    notes.forEach((text, row) => g.fillText(text, x + 11, below + row * (NOTE + 4)));
    return;
  }
  g.textAlign = "right";
  // In a short block they share its height.
  const step = Math.min(NOTE + 4, (height - 8) / 2);
  notes.forEach((text, row) => g.fillText(text, right, top + NOTE + 3 + row * step));
  g.textAlign = "left";
}
