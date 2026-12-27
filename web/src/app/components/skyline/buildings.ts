import { placeOf } from "../../utils/places";

/** Drawn 100 high from the ground up, and as wide as its time is long. `w` is that width. Both are SVG paths. */
type Draw = (w: number) => { walls: string; windows: string };

const box = (x: number, y: number, w: number, h: number) => `M${x} ${100 - y}h${w}v${h}h${-w}z`;
/** From the ground to `h`. */
const wall = (x: number, w: number, h: number) => box(x, h, w, h);
const roof = (x: number, w: number, y: number, h: number) =>
  `M${x} ${100 - y}l${w / 2} ${-h}l${w / 2} ${h}z`;
const disc = (x: number, y: number, r: number) =>
  `M${x - r} ${100 - y}a${r} ${r} 0 0 1 ${2 * r} 0a${r} ${r} 0 0 1 ${-2 * r} 0z`;

/** Where as many as fit begin, with the same room on both sides. */
function along(x: number, w: number, size: number, step: number, margin = 6) {
  const count = Math.max(1, Math.floor((w - margin + step - size) / step));
  const left = x + (w - ((count - 1) * step + size)) / 2;
  return Array.from({ length: count }, (_, i) => left + i * step);
}
/** Windows in rows. `tops` is how high each row reaches. */
const grid = (x: number, w: number, tops: number[], [wide, high]: [number, number], step: number) =>
  tops.flatMap((y) => along(x, w, wide, step).map((at) => box(at, y, wide, high))).join("");
const arches = (x: number, w: number, y: number, size: number, h: number, step: number) =>
  along(x, w, size, step, 4)
    .map(
      (at) =>
        `M${at} ${100 - y + h}v${-(h - size / 2)}a${size / 2} ${size / 2} 0 0 1 ${size} 0v${h - size / 2}z`,
    )
    .join("");
const bands = (w: number, tops: number[], high: number) =>
  tops.map((y) => box(4, y, w - 8, high)).join("");

/** With a long roof, and arches on the ground. */
const hall: Draw = (w) => ({
  walls: `${wall(0, w, 42)}M-3 58L6 44H${w - 6}L${w + 3} 58z`,
  windows: arches(0, w, 36, 6, 18, 12) + grid(0, w, [13], [6, 7], 12),
});
/** With columns under a gable. */
const temple: Draw = (w) => {
  const c = w / 2;
  return {
    walls: `${wall(0, w, 46)}${roof(c - 26, 52, 46, 14)}`,
    windows:
      grid(0, c - 24, [38, 20], [4.6, 11], 9.4) +
      grid(c + 24, c - 24, [38, 20], [4.6, 11], 9.4) +
      grid(c - 24, 48, [41], [4, 38], 8.4),
  };
};
const plain: Draw = (w) => ({
  walls: wall(0, w, 56),
  windows: grid(0, w, [48, 33, 18], [5, 8.4], 10),
});
/** Trees. */
const outdoors: Draw = (w) => ({
  walls: Array.from({ length: Math.max(1, Math.floor(w / 26)) }, (_, i) => {
    const [x, r] = [14 + i * 26, i % 2 ? 9 : 13];
    return wall(x - 1.2, 2.4, 22) + disc(x, 18 + r, r);
  }).join(""),
  windows: "",
});

/** The ones that people know from outside, in as few shapes as it takes. */
const BUILDINGS: Record<string, Draw> = {
  BH: hall,
  PH: hall,
  HBH: temple,
  POS: temple,
  MI: temple,
  HOA: temple,
  // Brick, with bays that stand out and tall windows.
  DH: (w) => {
    const bays = along(0, w, 22, 40, 0);
    return {
      walls:
        wall(0, w, 50) + bays.map((at) => wall(at, 22, 60) + box(at - 1.5, 63, 25, 3)).join(""),
      windows:
        bays.map((at) => grid(at, 22, [54, 31], [4.6, 17], 8)).join("") +
        along(0, w, 18, 40, 0)
          .slice(1)
          .map((at) => grid(at - 20, 18, [42, 22], [4, 10], 7))
          .join(""),
    };
  },
  // The round tower over the gable.
  HH: (w) => {
    const c = w / 2;
    return {
      walls: `${wall(0, w, 40)}${wall(c - 24, 48, 48)}${roof(c - 28, 56, 48, 13)}${wall(c - 11, 22, 82)}${box(c - 13, 82, 26, 3)}M${c - 11} 18a11 11 0 0 1 22 0z`,
      windows:
        grid(0, c - 24, [33], [4, 18], 9) +
        grid(c + 24, c - 24, [33], [4, 18], 9) +
        arches(c - 22, 44, 42, 10, 34, 14) +
        grid(c - 11, 22, [78], [2.6, 15], 5.2),
    };
  },
  // Concrete, with long bands of windows.
  WEH: (w) => ({
    walls: wall(0, w, 72) + wall(w * 0.62, Math.min(26, w * 0.24), 84),
    windows: bands(w, [64, 52, 40, 28, 16], 4.6),
  }),
  // Several boxes, and no window above another.
  GHC: (w) => {
    const rows = (x: number, share: number, top: number, count: number) =>
      Array.from({ length: count }, (_, row) =>
        grid(x * w + (row % 2) * 3.4, share * w - 3.4, [top - row * 11.5], [3.6, 7.4], 7.2),
      ).join("");
    return {
      walls: wall(0, w * 0.38, 66) + wall(w * 0.34, w * 0.3, 90) + wall(w * 0.6, w * 0.4, 56),
      windows: rows(0, 0.36, 60, 5) + rows(0.35, 0.28, 84, 7) + rows(0.64, 0.35, 50, 4),
    };
  },
  // Glass between fins, under a roof that is wider.
  TEP: (w) => ({
    walls: wall(3, w - 6, 60) + box(0, 66, w, 6) + wall(w * 0.36, w * 0.28, 76),
    windows:
      grid(3, w * 0.33 - 3, [54], [2.8, 48], 5.4) +
      grid(w * 0.64, w * 0.36 - 3, [54], [2.8, 48], 5.4) +
      box(w * 0.39, 70, w * 0.22, 62),
  }),
  // The gable with the round window, and the arcade.
  CUC: (w) => {
    const [at, g] = [w * 0.12, Math.min(44, w * 0.42)];
    return {
      walls: wall(0, w, 44) + wall(at, g, 58) + roof(at - 3, g + 6, 58, 24),
      windows:
        disc(at + g / 2, 63, 5.4) +
        arches(at, g, 48, 8, 20, 12) +
        arches(0, w, 22, 7, 19, 11) +
        grid(at + g, w * 0.88 - g, [37], [4.4, 9], 9),
    };
  },
  // Five niches.
  CFA: (w) => ({
    walls: wall(2, w - 4, 58) + box(0, 62, w, 5) + box(w * 0.3, 70, w * 0.4, 9),
    windows: arches(2, w - 4, 50, Math.min(13, w / 8), 40, Math.min(21, w / 5.2)),
  }),
  // Thin strips of metal from top to bottom.
  HL: (w) => ({
    walls: wall(4, w - 8, 12) + box(0, 64, w, 53),
    windows: grid(0, w, [60], [1.7, 45], 3.9),
  }),
  // The half circle of columns.
  MM: (w) => {
    const c = w / 2;
    return {
      walls: `${wall(0, w, 50)}${wall(c - 20, 40, 60)}M${c - 20} 40a20 10 0 0 1 40 0z`,
      windows:
        grid(0, c - 20, [42, 22], [4.4, 11], 9) +
        grid(c + 20, c - 20, [42, 22], [4.4, 11], 9) +
        grid(c - 20, 40, [52], [3.6, 44], 7.2),
    };
  },
  // Up on legs.
  SC: (w) => ({
    walls: box(0, 76, w, 48) + [0.1, 0.5, 0.86].map((at) => wall(w * at, 5, 30)).join(""),
    windows: bands(w, [69, 57, 45], 5.4),
  }),
  // A box with one large window.
  PCA: (w) => ({
    walls: wall(0, w, 50) + wall(w * 0.55, w * 0.32, 74),
    windows: box(w * 0.08, 42, w * 0.38, 34) + grid(w * 0.55, w * 0.32, [66], [2.4, 14], 6),
  }),
};

const OUTDOORS = /\b(cut|fence|lawn|mall|field|stadium|quad|garden|outside|outdoors)\b/i;

/** Where something is, as it stands on campus. `w` is how wide it gets, for a height of 100. */
export function buildingOf(place: string, w: number) {
  const { building, kind } = placeOf(place);
  if (building) return (BUILDINGS[building] ?? plain)(w);
  return (kind === "text" && OUTDOORS.test(place) ? outdoors : plain)(w);
}
