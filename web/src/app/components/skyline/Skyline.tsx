import type { CSSProperties } from "react";
import Building from "./Building";

/** Some that people know from outside: the building, how wide it is for its height, how high, and its ink. */
const ROW = [
  ["CFA", 1.5, 0.52, "#007bc0"],
  ["GHC", 1.15, 0.86, "#043673"],
  ["HH", 1.35, 1, "#182c4b"],
  ["CUC", 1.9, 0.56, "#719f94"],
  ["WEH", 1.1, 0.8, "#043673"],
  ["PCA", 1.4, 0.6, "#007bc0"],
] as const;

/** Campus on the horizon in front of a sun, at the foot of a poster. As wide as its box. */
export default function Skyline({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`skyline ${className}`}>
      <i className="skyline-sun" />
      {ROW.map(([place, wide, high, ink]) => (
        <span
          key={place}
          style={{ flexGrow: wide, height: `${high * 100}%`, "--building": ink } as CSSProperties}
        >
          <Building place={place} ratio={wide / high} />
        </span>
      ))}
    </div>
  );
}
