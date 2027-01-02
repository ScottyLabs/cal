import { Fragment, useMemo } from "react";
import dynamic from "next/dynamic";
import { BUILDINGS } from "../../utils/buildings";
import { MAP, MAP_BOX } from "../../utils/campusMap";
import { textOn } from "../../utils/orgColors";
import { boxOf, CAMPUS, codeSpot, largeSpot, shadowsAt, viewAround } from "./drawing";
import "~/styles/campus.css";

/** As large as the rest of the map, which is there first. */
const Ground = dynamic(() => import("./Ground"), { ssr: false });

/** For `lit`: the color of text, which is light in dark mode. */
export const INK = "currentColor";

/** In map units on all of campus, and in pixels around a building. */
const CODE = 11;
const CODE_AROUND = 13;

const SIZE: [number, number] = [320, 148];

type Props = {
  /** The buildings that stand out, each with its color. */
  lit?: Record<string, string>;
  /** Below the code of a lit building: when something begins there. */
  notes?: ReadonlyMap<string, string>;
  /** Shows only the part of campus around this building. */
  around?: string;
  /** With `around`: the width and height of its box in pixels. In a wider one it grows, and a narrower one cuts off its sides. */
  size?: [number, number];
  /** Writes the code of each building on it, where there is room. */
  withCodes?: boolean;
  /** For all of campus as large as it gets, in map units: how large a code is, and on a lit building at most. It has the size that fits. */
  codeSize?: [number, number];
  /** The lit building that matters right now. The others fade. */
  chosen?: string;
  /** On our clock: draws the shadows of that time. */
  at?: Date;
  className?: string;
};

/** Our drawing of campus. What it shows is also said in words next to it, so screen readers skip it. */
export default function CampusMap({
  lit,
  notes,
  around,
  size: [width, height] = SIZE,
  withCodes,
  codeSize,
  chosen,
  at,
  className = "",
}: Props) {
  const isLarge = !!codeSize;
  const [small, large] = codeSize ?? [CODE, CODE];
  const { viewBox, codes, fontSize } = useMemo(() => {
    const crop = around ? viewAround(around, [width, height]) : undefined;
    const fontSize = crop ? CODE_AROUND * crop.scale : small;
    const view = crop?.view ?? (isLarge ? CAMPUS : undefined);
    const isInside = ({ x, y }: { x: number; y: number }) =>
      !view ||
      (Math.abs(x - view.x - view.width / 2) < view.width / 2 - fontSize &&
        Math.abs(y - view.y - view.height / 2) < view.height / 2 - fontSize / 2);
    return {
      viewBox: view ? [view.x, view.y, view.width, view.height].join(" ") : MAP_BOX,
      fontSize,
      codes: withCodes
        ? Object.keys(MAP)
            // Some are only a part of the drawing, without a name.
            .filter((code) => code in BUILDINGS)
            .map((code) => ({
              code,
              ...(isLarge ? largeSpot(code, small, large) : codeSpot(code, fontSize)),
            }))
            .filter(isInside)
        : [],
    };
  }, [around, width, height, withCodes, isLarge, small, large]);
  const time = at?.getTime();
  const shadows = useMemo(() => (time ? shadowsAt(new Date(time)) : ""), [time]);
  const isFaded = (code: string) => !!chosen && code !== chosen && !!lit?.[code];

  const placed = codes.map(({ code, largest, ...spot }) => {
    const color = lit?.[code];
    const fits = largest >= fontSize;
    if (fits || !color) return { code, ...spot, size: color ? largest : fontSize, color, fits };
    // A lit one that is too small for its code has it below.
    const box = boxOf(code);
    const below = { x: box.x + box.width / 2, y: box.y + box.height + fontSize * 0.7 };
    return { code, ...below, size: fontSize, color, fits };
  });
  const isUnder = ({ x, y }: { x: number; y: number }) =>
    placed.some(
      (other) =>
        other.color &&
        !other.fits &&
        Math.abs(other.x - x) < 2 * fontSize &&
        Math.abs(other.y - y) < fontSize,
    );
  const letters = placed.filter((letter) => letter.color || (letter.fits && !isUnder(letter)));

  return (
    <svg
      aria-hidden
      viewBox={viewBox}
      preserveAspectRatio={around ? "xMidYMid slice" : undefined}
      className={`campus text-ink ${around ? "campus-around" : "overflow-visible"} ${className}`}
      style={around ? { aspectRatio: `${width} / ${height}`, minHeight: height } : undefined}
    >
      <Ground />
      {shadows && <path d={shadows} fill="var(--shade)" className="pointer-events-none" />}
      {Object.entries(MAP).map(([code, shape]) => (
        <path
          key={code}
          d={shape}
          data-building={code}
          fill="var(--walls)"
          className={isFaded(code) ? "opacity-25" : undefined}
          style={lit?.[code] ? { fill: lit[code] } : undefined}
        />
      ))}
      {letters.map(({ code, x, y, size, color, fits }) => {
        const isOnColor = color && fits && !isFaded(code);
        let ink = "fill-muted";
        if (color && !isFaded(code)) ink = fits && color === INK ? "fill-surface" : "fill-ink";
        // A light one is like paper, and has the color of text.
        const style = isOnColor && color.startsWith("#") ? { fill: textOn(color) } : undefined;
        const note = notes?.get(code);
        // With a time below it, both together are in the middle.
        const line = y + size * 0.36 - (note && fits ? fontSize * 0.55 : 0);
        return (
          <Fragment key={code}>
            <text
              x={x}
              y={line}
              textAnchor="middle"
              fontSize={size}
              className={`num ${ink}`}
              style={style}
            >
              {code}
            </text>
            {note && (
              <text
                x={x}
                y={line + fontSize * 1.15}
                textAnchor="middle"
                fontSize={fontSize}
                className={`num ${ink}`}
                style={style}
              >
                {note}
              </text>
            )}
          </Fragment>
        );
      })}
    </svg>
  );
}
