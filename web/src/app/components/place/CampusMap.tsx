import { useMemo } from "react";
import { MAP, MAP_BOX } from "../../utils/campusMap";
import { textOn } from "../../utils/orgColors";
import { boxOf, codeSpot, viewAround } from "./drawing";

/** For `lit`: the color of text, which is light in dark mode. */
export const INK = "currentColor";

/** In map units on all of campus, and in pixels around a building. */
const CODE = 11;
const CODE_AROUND = 13;

const SIZE: [number, number] = [320, 148];

type Props = {
  /** The buildings that stand out, each with its color. */
  lit?: Record<string, string>;
  /** Shows only the part of campus around this building. */
  around?: string;
  /** With `around`: the width and height of its box in pixels. In a wider one it grows, and a narrower one cuts off its sides. */
  size?: [number, number];
  /** Writes the code of each building on it, where there is room. */
  withCodes?: boolean;
  className?: string;
};

/** Our drawing of campus. What it shows is also said in words next to it, so screen readers skip it. */
export default function CampusMap({
  lit,
  around,
  size: [width, height] = SIZE,
  withCodes,
  className = "",
}: Props) {
  const { viewBox, codes, fontSize } = useMemo(() => {
    const crop = around ? viewAround(around, [width, height]) : undefined;
    const fontSize = crop ? CODE_AROUND * crop.scale : CODE;
    const view = crop?.view;
    const isInside = ({ x, y }: { x: number; y: number }) =>
      !view ||
      (Math.abs(x - view.x - view.width / 2) < view.width / 2 - fontSize &&
        Math.abs(y - view.y - view.height / 2) < view.height / 2 - fontSize / 2);
    return {
      viewBox: view ? [view.x, view.y, view.width, view.height].join(" ") : MAP_BOX,
      fontSize,
      codes: withCodes
        ? Object.keys(MAP)
            .map((code) => ({ code, ...codeSpot(code, fontSize) }))
            .filter(isInside)
        : [],
    };
  }, [around, width, height, withCodes]);

  return (
    <svg
      aria-hidden
      viewBox={viewBox}
      preserveAspectRatio={around ? "xMidYMid slice" : undefined}
      className={`text-ink ${className}`}
      style={around ? { aspectRatio: `${width} / ${height}`, minHeight: height } : undefined}
    >
      {Object.entries(MAP).map(([code, shape]) => (
        <path
          key={code}
          d={shape}
          data-building={code}
          className="fill-fill-strong"
          style={lit?.[code] ? { fill: lit[code] } : undefined}
        />
      ))}
      {codes.map(({ code, x, y, fits }) => {
        const color = lit?.[code];
        if (!fits && !color) return null;
        // One that is too small for its code has it below.
        const box = boxOf(code);
        let ink = "fill-muted";
        if (color) ink = fits && color === INK ? "fill-surface" : "fill-ink";
        return (
          <text
            key={code}
            x={fits ? x : box.x + box.width / 2}
            y={(fits ? y : box.y + box.height + fontSize * 0.7) + fontSize * 0.36}
            textAnchor="middle"
            fontSize={fontSize}
            className={`num ${ink}`}
            style={color && color !== INK && fits ? { fill: textOn(color) } : undefined}
          >
            {code}
          </text>
        );
      })}
    </svg>
  );
}
