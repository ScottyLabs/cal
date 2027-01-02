/** What a poster is drawn from. */
export type PosterEvent = {
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  /** The one that the host picked, below POSTERS. Without one it follows from the title. */
  poster?: number | null;
  /** The one that the host uploaded: where the API has it, or itself as a data URL while it is not saved. */
  picture?: string | null;
};

/** The flat ink around a picture: the color of its edge, which the API and a data URL both name. */
export const paperOf = (picture: string) =>
  `#${/(?:paper=|\/)([0-9a-f]{6})/.exec(picture.slice(0, 60))?.[1] ?? "16171a"}`;

export const pictureUrl = (picture: string) =>
  picture.startsWith("data:") ? picture : `${process.env.NEXT_PUBLIC_API_URL}/pictures/${picture}`;

export const POSTER_WIDTH = 400;
const KINDS = ["subject", "clock", "date", "sky"] as const;
type Kind = (typeof KINDS)[number];
/** What is drawn from the time alone. */
const TIMES = KINDS.slice(1);

/** What a title says for certain that an event is. A word that can mean two things is not here: a drawing that is wrong is worse than none. */
const SUBJECTS = {
  basketball: "basketball",
  music: "concert|opera|orchestra|recital|philharmonic|choir|(?:wind|contemporary|jazz) ensemble",
  chess: "chess",
  games: "board games?|game night",
  film: "film|movie|screening",
  food: "lunch|dinner|brunch|breakfast|potluck",
  book: "bible study|book club",
  writing: "writing",
  career: "career|resume|internships?",
  meeting: "meeting",
} as const;
export type Subject = keyof typeof SUBJECTS;

const WORDS = Object.entries(SUBJECTS).map(
  ([subject, words]) => [subject as Subject, new RegExp(`\\b(?:${words})\\b`, "i")] as const,
);

export const subjectOf = (title: string) => WORDS.find(([, words]) => words.test(title))?.[0];

/** Paper, text, and the one shape. */
const INKS = [
  ["#c41230", "#f3ead2", "#fdb515"],
  ["#043673", "#fdb515", "#ef3a47"],
  ["#e4dac4", "#b80f2b", "#043673"],
  ["#1f4c4c", "#e4dac4", "#fdb515"],
  ["#fdb515", "#182c4b", "#c41230"],
  ["#007bc0", "#ffffff", "#182c4b"],
  ["#182c4b", "#ef9aa0", "#ef3a47"],
  ["#719f94", "#182c4b", "#f3ead2"],
] as const;

// Also in models/picture.py of the API.
const hash = (text: string) =>
  [...text].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) >>> 0, 7);

const POSTERS = KINDS.length * INKS.length;

/** Which of all posters it is. The same title always gets the same one, so that a weekly event is known by it. */
export const posterNumber = ({ title, poster }: Pick<PosterEvent, "title" | "poster">) =>
  poster ?? hash(title) % POSTERS;

/** Each time another picture in other inks, until all were shown. */
export function anotherPoster(event: PosterEvent) {
  const next = (posterNumber(event) + 5) % POSTERS;
  // Without a subject that one is a clock again.
  const isAgain = KINDS[next % KINDS.length] === "subject" && !subjectOf(event.title);
  return isAgain ? (next + 5) % POSTERS : next;
}

export function posterStyle(event: PosterEvent) {
  const seed = posterNumber(event);
  const subject = subjectOf(event.title);
  let kind: Kind = KINDS[seed % KINDS.length]!;
  // What it is says more than when, which is below it. Only a host who wants another one gets that.
  if (subject && event.poster == null) kind = "subject";
  // An event without hours has nothing to show on a clock or in the sky.
  else if (event.allDay) kind = subject && kind === "subject" ? kind : "date";
  else if (!subject && kind === "subject") {
    kind = event.poster == null ? TIMES[hash(event.title) % TIMES.length]! : "clock";
  }
  const [paper, text, shape] = INKS[(seed >>> 2) % INKS.length]!;
  return { kind, subject, look: hash(event.title) >>> 5, paper, text, shape };
}

/** Letters that are as wide as they are high, such as Chinese ones. */
const WIDE = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFF60]/g;

const countOf = (word: string, letters: RegExp) => word.match(letters)?.length ?? 0;

/** How many lines a title takes, with about so many letters in each. Capitals are wider, and a line can end after any of the wide ones. */
function linesOf(title: string, letters: number) {
  let [lines, used] = [1, 0];
  for (const word of title.trim().split(/\s+/)) {
    const wide = countOf(word, WIDE);
    const length = word.length + 0.3 * countOf(word, /[A-Z]/g) + wide;
    if (used > 0 && used + 1 + length > letters) [lines, used] = [lines + 1, length];
    else used += length + Number(used > 0);
    if (wide > 0) [lines, used] = [lines + Math.floor(used / letters), used % letters];
  }
  return lines;
}

/** Longer titles are set smaller, so that they end above the picture. */
export function sizeOf(title: string) {
  if (linesOf(title, 12) <= 2) return "s";
  if (linesOf(title, 18) <= 3) return "l";
  return linesOf(title, 23) <= 4 ? "xl" : "xxl";
}

export const hoursOf = (date: Date) => date.getHours() + date.getMinutes() / 60;

/** The part of a clock face between two hours, at most all of it. */
export function clockSlice(from: number, length: number, x: number, y: number, radius: number) {
  const point = (hour: number) => {
    const angle = ((hour % 12) / 12) * 2 * Math.PI - Math.PI / 2;
    return `${(x + radius * Math.cos(angle)).toFixed(1)} ${(y + radius * Math.sin(angle)).toFixed(1)}`;
  };
  const span = Math.min(11.9, Math.max(0.6, length));
  return `M${x} ${y}L${point(from)}A${radius} ${radius} 0 ${span > 6 ? 1 : 0} 1 ${point(from + span)}Z`;
}
