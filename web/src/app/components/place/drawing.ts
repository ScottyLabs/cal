import { BUILDINGS } from "../../utils/buildings";
import { MAP } from "../../utils/campusMap";
import { instantOf } from "../../utils/clock";
import { sunOver } from "../../utils/sky";

type Point = { x: number; y: number };
type Box = Point & { width: number; height: number };

/** Its walls: a building can have several parts. */
const partsOf = (code: string): Point[][] =>
  MAP[code]!.split("Z")
    .filter(Boolean)
    .map((part) =>
      [...part.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => ({
        x: Number(x),
        y: Number(y),
      })),
    );

/** All shapes go around the same way, because two that do not would leave a hole where they overlap. */
function turned(shape: Point[]) {
  const area = shape.reduce((sum, { x, y }, i) => {
    const next = shape[(i + 1) % shape.length]!;
    return sum + x * next.y - next.x * y;
  }, 0);
  return area < 0 ? [...shape].reverse() : shape;
}

export function boxOf(code: string): Box {
  const points = partsOf(code).flat();
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Of all buildings, with a little room around them. MAP_BOX has more of it at the top. */
export const CAMPUS: Box = { x: -10, y: 64, width: 634, height: 560 };

/** Map units in a pixel, which shows the neighbors of most buildings. */
const SCALE = 0.78;
const MARGIN = 12;

/** The part of campus around a building, for a box of this many pixels. A large building is shown from further away. */
export function viewAround(code: string, [width, height]: [number, number]) {
  const box = boxOf(code);
  const scale = Math.max(
    SCALE,
    (box.width + 2 * MARGIN) / width,
    (box.height + 2 * MARGIN) / height,
  );
  const view = {
    x: box.x + (box.width - width * scale) / 2,
    y: box.y + (box.height - height * scale) / 2,
    width: width * scale,
    height: height * scale,
  };
  return { view, scale };
}

const sunAt = (time: Date) => sunOver(new Date(instantOf(time)));

/** The last light is gone. `time` is on our clock. */
export const isNight = (time: Date) => sunAt(time).height < -4;

/** In map units, by the number of floors that we know. It is lower than it is, or the shadows would hide the paths. */
const heightOf = (code: string) => 2 + (BUILDINGS[code]?.floors?.split(" ").length ?? 4) / 4;
/** How many times its height a shadow is at most, when the sun is low. */
const LONGEST = 3;

/** The shadows of all buildings as one shape, or nothing without the sun. */
export function shadowsAt(time: Date) {
  const { height, side } = sunAt(time);
  if (height <= 0) return "";
  const [up, along] = [height, side].map((degrees) => (degrees * Math.PI) / 180) as [
    number,
    number,
  ];
  const length = Math.min(LONGEST, 1 / Math.tan(up));
  return Object.keys(MAP)
    .flatMap((code) => {
      const reach = length * heightOf(code);
      const move = ({ x, y }: Point) => ({
        x: x - Math.sin(along) * reach,
        y: y + Math.cos(along) * reach,
      });
      // What each wall passes over on the way, and the roof at the end.
      return partsOf(code).flatMap((part) => [
        part.map(move),
        ...part.map((a, i) => {
          const b = part[(i + 1) % part.length]!;
          return [a, b, move(b), move(a)];
        }),
      ]);
    })
    .map(turned)
    .map((shape) => `M${shape.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`)
    .join("");
}

/** How far a point is from a wall. */
function distance(point: Point, a: Point, b: Point) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const along = ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const at = Math.max(0, Math.min(1, along));
  return Math.hypot(point.x - a.x - at * dx, point.y - a.y - at * dy);
}

/** Three letters in condensed type are this much wider than high. */
const FLAT = 2.2;
const STEPS = 16;

/** Where the code of a building goes: nearest to its middle where there is room for it, and else where there is the most. `largest` is the size that fits there, up to the one asked for. */
export function codeSpot(code: string, size: number) {
  // Higher than it is, so that the room for a line of text is a circle.
  const walls = partsOf(code).flatMap((part) => {
    const points = part.map(({ x, y }) => ({ x, y: y * FLAT }));
    return points.map((point, i) => [point, points[(i + 1) % points.length]!] as const);
  });
  const { x, y, width, height } = boxOf(code);
  const middle = { x: x + width / 2, y: y + height / 2 };
  const wide = code.length > 2 ? 1 : 0.8;
  const needed = size * wide;

  let best = { ...middle, room: 0, away: Infinity };
  for (let i = 0; i <= STEPS; i++) {
    for (let j = 0; j <= STEPS; j++) {
      const spot = { x: x + (width * i) / STEPS, y: y + (height * j) / STEPS };
      const point = { x: spot.x, y: spot.y * FLAT };
      const crossed = walls.filter(
        ([a, b]) =>
          a.y > point.y !== b.y > point.y &&
          point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x,
      );
      if (crossed.length % 2 === 0) continue;
      const room = Math.min(needed, ...walls.map(([a, b]) => distance(point, a, b)));
      const away = Math.hypot(spot.x - middle.x, spot.y - middle.y);
      if (room > best.room || (room === best.room && away < best.away)) {
        best = { ...spot, room, away };
      }
    }
  }
  const fits = best.room >= needed;
  return { x: best.x, y: best.y, largest: fits ? size : best.room / wide };
}

/** Of the largest size that fits, so that a code does not touch the walls. */
const LOOSE = 0.88;

/** The same for a code that is as large as it fits, from `least` to `most`: a little smaller than it could be, which gets it nearer to the middle. */
export function largeSpot(code: string, least: number, most: number) {
  const spot = codeSpot(code, most);
  if (spot.largest === most || spot.largest < least) return spot;
  return codeSpot(code, Math.max(least, spot.largest * LOOSE));
}
