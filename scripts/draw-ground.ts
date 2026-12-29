// `deno run -A scripts/draw-ground.ts`: draws the streets, lawns and paths around the buildings of campusMap.ts from OpenStreetMap, and writes them to campusGround.ts. Run it again when campus changes.
import { join } from "node:path";
import { MAP } from "../web/src/app/utils/campusMap.ts";

type Point = [number, number];
type Box = [left: number, top: number, right: number, bottom: number];
type Way = { tags: Record<string, string>; geometry: { lat: number; lon: number }[] };

const OUT = join(import.meta.dirname!, "../web/src/app/utils/campusGround.ts");
const AREA = "40.4365,-79.9550,40.4520,-79.9310";
/** In units of the drawing: what a wide window shows around campus. */
const WIDE: Box = [-420, -200, 1030, 780];
/** Paths are only drawn on campus itself. */
const CAMPUS: Box = [-20, 60, 640, 600];
/** Points that are closer than this to the line without them are left out. */
const ROUGH = 1;
/** Areas that cover less are left out. */
const SMALL = 200;

/** Buildings whose outline is the same there, to lay one drawing over the other. */
const SAME = {
  DH: "Doherty Hall",
  CUC: "Cohon University Center",
  PCA: "Purnell Center for the Arts",
  CYH: "Cyert Hall",
  CIC: "Collaborative Innovation Center",
  HL: "Hunt Library",
  MM: "Margaret Morrison Carnegie Hall",
  NSH: "Newell-Simon Hall",
  AH: "Alumni House",
  WH: "Warner Hall",
};
/** In meters. */
const ROADS: Record<string, number> = {
  trunk: 12,
  primary: 12,
  secondary: 11,
  tertiary: 9,
  residential: 7,
  unclassified: 7,
};
const LAWNS = ["grass", "garden", "recreation_ground", "park", "golf_course"];
const FIELDS = ["pitch", "track", "stadium", "wood", "forest"];
const PATHS = ["footway", "path", "pedestrian"];

const query = `[out:json][timeout:60];(${["highway", "leisure", "landuse", "natural"]
  .map((key) => `way["${key}"](${AREA});`)
  .join("")}way["building"]["name"](${AREA}););out geom;`;
const response = await fetch("https://overpass-api.de/api/interpreter", {
  method: "POST",
  headers: { "User-Agent": "draw-ground/1.0" },
  body: new URLSearchParams({ data: query }),
});
if (!response.ok) throw new Error(`OpenStreetMap answered ${response.status}`);
const ways: Way[] = ((await response.json()) as { elements: Way[] }).elements;

function middle(points: Point[]): Point {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** The line through these, as [slope, start]. */
function fit(from: number[], to: number[]) {
  const mean = (all: number[]) => all.reduce((a, b) => a + b) / all.length;
  const [a, b] = [mean(from), mean(to)];
  const slope =
    from.reduce((sum, x, i) => sum + (x - a) * (to[i]! - b), 0) /
    from.reduce((sum, x) => sum + (x - a) ** 2, 0);
  return [slope, b - slope * a] as const;
}

const pairs = Object.entries(SAME).map(([code, name]) => {
  const way = ways.find(({ tags }) => tags.building && tags.name === name);
  if (!way) throw new Error(`OpenStreetMap has no building named ${name}`);
  const ours = [...MAP[code]!.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]): Point => [
    Number(x),
    Number(y),
  ]);
  const theirs = way.geometry.map(({ lon, lat }): Point => [lon, lat]);
  return [middle(theirs), middle(ours)] as const;
});
const [toX, x0] = fit(
  pairs.map(([[lon]]) => lon),
  pairs.map(([, [x]]) => x),
);
const [toY, y0] = fit(
  pairs.map(([[, lat]]) => lat),
  pairs.map(([, [, y]]) => y),
);
const off = Math.max(
  ...pairs.map(([[lon, lat], [x, y]]) => Math.hypot(toX * lon + x0 - x, toY * lat + y0 - y)),
);
if (off > 4) throw new Error(`The drawings do not fit: ${off.toFixed(1)} units apart`);
/** Units of the drawing in a meter. */
const METER = -toY / 111_132;

const isIn =
  ([left, top, right, bottom]: Box) =>
  ([x, y]: Point) =>
    x > left && x < right && y > top && y < bottom;

/** Without the points that hardly change the line (Douglas-Peucker). */
function simple(points: Point[]): Point[] {
  const [first, last] = [points[0]!, points.at(-1)!];
  const [dx, dy] = [last[0] - first[0], last[1] - first[1]];
  const length = Math.hypot(dx, dy);
  let [far, at] = [0, 0];
  points.forEach(([x, y], i) => {
    const away = length
      ? Math.abs(dy * (x - first[0]) - dx * (y - first[1])) / length
      : Math.hypot(x - first[0], y - first[1]);
    if (away > far) [far, at] = [away, i];
  });
  if (far <= ROUGH) return [first, last];
  return [...simple(points.slice(0, at + 1)).slice(0, -1), ...simple(points.slice(at))];
}

/** How much an area covers, and below zero when it goes around the other way. */
const sizeOf = (points: Point[]) =>
  points.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length]!;
    return sum + x * nextY - nextX * y;
  }, 0) / 2;

/** Areas are cut at the edge, and lines end behind it. */
function cut(points: Point[], isArea: boolean, box: Box): Point[] {
  const isInside = isIn(box);
  if (!points.some(isInside)) return [];
  const [left, top, right, bottom] = box;
  if (isArea) {
    return points.map(([x, y]) => [
      Math.max(left, Math.min(right, x)),
      Math.max(top, Math.min(bottom, y)),
    ]);
  }
  const from = Math.max(0, points.findIndex(isInside) - 1);
  return points.slice(from, points.findLastIndex(isInside) + 2);
}

function draw(all: Way[], isArea: boolean, box = WIDE) {
  return (
    all
      .map(({ geometry }) =>
        cut(
          geometry.map(({ lon, lat }): Point => [toX * lon + x0, toY * lat + y0]),
          isArea,
          box,
        ),
      )
      .filter((points) => (isArea ? Math.abs(sizeOf(points)) > SMALL : points.length > 1))
      // Two that go around different ways would leave a hole where they overlap.
      .map((points) => (isArea && sizeOf(points) < 0 ? points.toReversed() : points))
      .map((points) => simple(points).map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`))
      .map((points) => points.filter((point, i) => point !== points[i - 1]))
      .filter((points) => points.length > (isArea ? 3 : 1))
      .map((points) => `M${points.join("L")}${isArea ? "Z" : ""}`)
      .join("")
  );
}

const isArea = ({ geometry }: Way) => {
  const [first, last] = [geometry[0]!, geometry.at(-1)!];
  return first.lat === last.lat && first.lon === last.lon;
};
const areas = (kinds: string[]) =>
  draw(
    ways.filter(
      (way) =>
        isArea(way) &&
        [way.tags.leisure, way.tags.landuse, way.tags.natural].some((kind) =>
          kinds.includes(kind ?? ""),
        ),
    ),
    true,
  );
const isOutside = ({ tags }: Way) => !tags.tunnel && !tags.indoor && !tags.covered;
const roads = [...new Set(Object.values(ROADS))].map((width) => ({
  width: Math.round(width * METER * 10) / 10,
  path: draw(
    ways.filter((way) => ROADS[way.tags.highway ?? ""] === width && isOutside(way)),
    false,
  ),
}));
const paths = draw(
  ways.filter(
    (way) =>
      PATHS.includes(way.tags.highway ?? "") &&
      !["sidewalk", "crossing"].includes(way.tags.footway ?? "") &&
      isOutside(way),
  ),
  false,
  CAMPUS,
);

const text = `/** What is around the buildings of campusMap.ts, in the same units: made by scripts/draw-ground.ts from OpenStreetMap (openstreetmap.org/copyright). */
export const LAWNS = ${JSON.stringify(areas(LAWNS))};
export const FIELDS = ${JSON.stringify(areas(FIELDS))};
export const PATHS = ${JSON.stringify(paths)};
export const ROADS = ${JSON.stringify(roads)};
`;
await Deno.writeTextFile(OUT, text);
console.log(`Written, ${(text.length / 1000).toFixed(0)} kB, at most ${off.toFixed(1)} units off`);
