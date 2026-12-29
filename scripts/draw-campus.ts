// `deno run -A scripts/draw-campus.ts`: draws the buildings from CMU Maps (campusMap.ts), and the streets, lawns and paths around them from OpenStreetMap (campusGround.ts). Run it again when campus changes. Without a change there, it writes the same files.
import { join } from "node:path";

type Point = [number, number];
type Box = [left: number, top: number, right: number, bottom: number];
type Way = { tags: Record<string, string>; geometry: { lat: number; lon: number }[] };

const OUT = join(import.meta.dirname!, "../web/src/app/utils");
const AREA = "40.4365,-79.9550,40.4520,-79.9310";
/** In units of the drawing: what a wide window shows around campus. */
const WIDE: Box = [-420, -200, 1030, 780];
/** Paths are only drawn on campus itself. */
const CAMPUS: Box = [-20, 60, 640, 600];
/** Points that are closer than this to the line without them are left out. */
const ROUGH = 1;
/** Areas that cover less are left out. */
const SMALL = 200;

/** What people call campus. The others that CMU Maps has are further away, or houses beside it. */
const BUILDINGS =
  "AH AN BH BR CFA CIC CUC CYH DH DON EDS FM GHC GQ1 GQ2 GQ3 GQ4 GQ5 GQ6 HBH HH HL HOA MM MOE MOR NSH PC PCA PH POS REH RES SC SCO SH TCS TEP WEH WH WWG".split(
    " ",
  );
/** All of these, with room at the top for the time on the hallway screen. */
const BOX = "-10 -125 635 760";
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
  .join("")});out geom;`;
const response = await fetch("https://overpass-api.de/api/interpreter", {
  method: "POST",
  headers: { "User-Agent": "draw-campus/1.0" },
  body: new URLSearchParams({ data: query }),
});
if (!response.ok) throw new Error(`OpenStreetMap answered ${response.status}`);
const ways: Way[] = ((await response.json()) as { elements: Way[] }).elements;

/** Where the drawing begins, and how many units of it a degree is. The same everywhere on campus. */
const [NORTH, WEST] = [40.4468, -79.9475];
const DEGREE = 100_000;
const place = ({ lat, lon }: { lat: number; lon: number }): Point => [
  (lon - WEST) * DEGREE * Math.cos((40.443 * Math.PI) / 180),
  (NORTH - lat) * DEGREE,
];
/** Units of the drawing in a meter. */
const METER = DEGREE / 111_132;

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
      .map(({ geometry }) => cut(geometry.map(place), isArea, box))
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

const text = `/** What is around the buildings of campusMap.ts, in the same units: made by scripts/draw-campus.ts from OpenStreetMap (openstreetmap.org/copyright). */
export const LAWNS = ${JSON.stringify(areas(LAWNS))};
export const FIELDS = ${JSON.stringify(areas(FIELDS))};
export const PATHS = ${JSON.stringify(paths)};
export const ROADS = ${JSON.stringify(roads)};
`;
await Deno.writeTextFile(join(OUT, "campusGround.ts"), text);

type Building = { shape: { latitude: number; longitude: number }[][] };
const outlines = await fetch("https://api.cmumaps.com/buildings");
if (!outlines.ok) throw new Error(`CMU Maps answered ${outlines.status}`);
const buildings = (await outlines.json()) as Record<string, Building>;
const round = (value: number) => Math.round(value * 10) / 10;
const shapes = BUILDINGS.map((code) => {
  const shape = buildings[code]?.shape;
  if (!shape?.length) throw new Error(`CMU Maps has no outline of ${code}`);
  const parts = shape.map((part) => {
    // The last point is the first one again.
    const points = part.slice(0, -1).map(({ latitude, longitude }) => {
      const [x, y] = place({ lat: latitude, lon: longitude });
      return `${round(x)} ${round(y)}`;
    });
    return `M${points.join("L")}Z`;
  });
  return `  ${code}: "${parts.join("")}",\n`;
});
await Deno.writeTextFile(
  join(OUT, "campusMap.ts"),
  `/** The buildings of campus from above, by the codes of buildings.ts, as SVG paths: made by scripts/draw-campus.ts from the outlines in https://api.cmumaps.com/buildings, north up. */
export const MAP_BOX = "${BOX}";
export const MAP: Record<string, string> = {
${shapes.join("")}};
`,
);
const others = Object.keys(buildings).filter(
  (code) => buildings[code]!.shape?.length && !BUILDINGS.includes(code),
);
console.log(`Drawn. CMU Maps also has ${others.join(", ")}.`);
