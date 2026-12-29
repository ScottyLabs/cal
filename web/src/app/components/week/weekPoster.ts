import { shortName } from "../../utils/api/organizations";
import { formatMinutes } from "../../utils/dateService";
import { groupBy } from "../../utils/helpers";
import { inLanes } from "../../utils/lanes";
import { onPaper, textOn } from "../../utils/orgColors";
import { belongsTo, endOf, hasHours, isExam, type Session, startOf } from "../../utils/session";
import { dayKey, minutesOn } from "../../utils/days";
import { placeOf, placeText } from "../../utils/places";
import { buildingOf } from "../skyline/buildings";
import { weekday } from "../calendar/DayNumber";

/** Paper, and the text on it. */
export const PAPERS = [
  ["#f3ead2", "#16171a"],
  ["#ffffff", "#16171a"],
  ["#16171a", "#ffffff"],
  ["#043673", "#fdb515"],
  ["#fdb515", "#182c4b"],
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
  /** The id of the course or club, which gives it its color. */
  host: number;
  lane: number;
  lanes: number;
};
type Week = {
  days: { name: string; blocks: Block[] }[];
  from: number;
  to: number;
  /** The courses in full: ["15-122", "Principles of Imperative Computation"]. */
  courses: { number: string; name: string; host: number }[];
  /** Each building the person is in that week, with a room in it, and for how many minutes. */
  buildings: { place: string; host: number; minutes: number }[];
};

/** Their own sections as they are every week, also when they go to another one this time, and the events they go to that week, without their own Google events and without help to drop in to. A weekend is only there with something on it. */
export function weekOf(days: Date[], sessions: Session[], withEvents: boolean): Week {
  const shown = sessions.filter(
    (session) =>
      hasHours(session) &&
      (session.kind === "class" && !isExam(session)
        ? session.every
        : session.going && (session.kind === "class" || (withEvents && session.kind === "event"))),
  );
  const drawn = days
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
            // Not the name of a person: it is the event that they hold.
            name: session.is_personal ? session.title : shortName(session.host),
            place: placeText(session.location),
            host: belongsTo(session),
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
    return { number, name, host: belongsTo(first!) };
  });
  const buildings = groupBy(
    all.filter(({ place }) => placeOf(place).building),
    ({ place }) => placeOf(place).building!,
  )
    .map((group) => ({
      place: group[0]!.place,
      host: group[0]!.host,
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
  /** "Week of February 1" */
  title: string;
  /** Of the person, when it is to be there. */
  name?: string;
  /** One of PAPERS. */
  paper: number;
  colorOf: (host: number) => string;
  detail: Detail;
  font: string;
};

/** Draws a week as a poster of WIDTH by HEIGHT, in flat ink. */
export function drawWeek(g: CanvasRenderingContext2D, week: Week, options: Options) {
  const { title, name, detail, font } = options;
  const [paper, text] = PAPERS[options.paper]!;
  const colorOf = (host: number) => onPaper(options.colorOf(host), paper);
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

  // The name as wide as the poster, and the week above it.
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
      const color = colorOf(block.host);
      g.fillStyle = color;
      g.fillRect(x, top, width, height);
      if (detail !== "none") {
        g.fillStyle = textOn(color);
        drawText(g, block, { x, top, width, height }, isFull, setFont);
      }
    }
  });

  week.courses.slice(0, rows * 2).forEach(({ number, name: course, host }, i) => {
    const half = inside / 2;
    const [x, line] = [MARGIN + (i % 2) * half, list + Math.floor(i / 2) * LINE];
    setFont(700, 25, "condensed");
    const wide = 84;
    g.fillStyle = colorOf(host);
    g.fillRect(x, line, wide, 30);
    g.fillStyle = textOn(colorOf(host));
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
  for (const { place, host, minutes } of standing) {
    const width = Math.min(TALL * 3.4, Math.max(TALL * 0.55, (minutes / total) * room));
    if (x + width > WIDTH - MARGIN + 1) break;
    const { walls, windows } = buildingOf(place, (width / TALL) * 100);
    g.save();
    g.translate(x, HEIGHT - TALL);
    g.scale(TALL / 100, TALL / 100);
    g.fillStyle = colorOf(host);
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

/** The smaller text of a block, and how high its capitals are. */
const [NOTE, CAPITAL] = [17, 12];

/** The name does not get smaller than this for them. */
const READABLE = 20;

/** Higher than this, a block has a line below its name. */
const TWO_LINES = 56;

/** The name as large as it fits. In a short block the time and the place are beside it. A longer one has the time below, and one that is long or shares its hour both. The place goes first where they leave the name no room, then the time: never a place alone. */
function drawText(
  g: CanvasRenderingContext2D,
  { name, place, start, end, lanes }: Block,
  { x, top, width, height }: Box,
  isFull: boolean,
  setFont: SetFont,
) {
  const setNote = () => setFont(600, NOTE, "semi-condensed");
  const wide = (text: string) => g.measureText(text).width;
  const words = name.split(" ");

  /** The name in lines, with these notes to its right and below it. A long one gets smaller until all of it is there. */
  const fit = (beside: string[], below: string[]) => {
    setNote();
    const inside = width - 20 - Math.max(0, ...beside.map((text) => wide(text) + 8));
    const free = height - 10 - (below.length > 0 ? below.length * (NOTE + 4) + 4 : 0);
    const largest = Math.max(1, Math.min(46, free));
    setFont(700, largest, "condensed");
    let letters = Math.min(largest, (largest * inside) / Math.max(...words.map(wide)));
    const fitted = () => {
      setFont(700, letters, "condensed");
      return linesOf(g, words, inside);
    };
    let lines = fitted();
    while (lines.length * letters * 0.98 > free && letters > SMALLEST) {
      letters *= 0.92;
      lines = fitted();
    }
    const room = Math.max(1, Math.floor(free / (letters * 0.98)));
    return { beside, below, letters, lines: lines.slice(0, room) };
  };

  setNote();
  const [half, whole] = [width * 0.46, width - 20];
  const time = formatMinutes(start, end).replaceAll(/ [AP]M/g, "");
  /** The place in so much room, or only its building. */
  const placeIn = (room: number) =>
    [place, placeOf(place).building ?? ""].filter((text) => text && wide(text) <= room).slice(0, 1);
  // What each has beside the name, and what below it, best first.
  const options: [beside: string[], below: string[]][] = [];
  if (isFull && (height >= 100 || lanes > 1)) {
    if (wide(time) <= whole) options.push([[], [time, ...placeIn(whole)]], [[], [time]]);
  } else if (isFull) {
    if (height >= TWO_LINES && wide(time) <= whole)
      options.push([placeIn(half), [time]], [[], [time]]);
    if (wide(time) <= half) options.push([[time, ...placeIn(half)], []], [[time], []]);
  }
  const alone = fit([], []);
  const { beside, below, letters, lines } =
    options
      .map((option) => fit(...option))
      .find((option) => option.letters >= Math.min(READABLE, alone.letters)) ?? alone;

  setFont(700, letters, "condensed");
  lines.forEach((line, row) =>
    g.fillText(line, x + 10, top + letters * 0.78 + 9 + row * letters * 0.98),
  );
  setNote();
  const under = top + 9 + lines.length * letters * 0.98 + NOTE;
  below.forEach((text, row) => g.fillText(text, x + 11, under + row * (NOTE + 4)));
  g.textAlign = "right";
  // In a short block two of them share its height, with as much above them as below.
  const step = Math.min(NOTE + 4, (height - 8) / 2);
  const first = Math.min(NOTE + 3, (height - (beside.length - 1) * step + CAPITAL) / 2);
  beside.forEach((text, row) => g.fillText(text, x + width - 9, top + first + row * step));
  g.textAlign = "left";
}
