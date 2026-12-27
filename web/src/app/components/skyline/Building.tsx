import { buildingOf } from "./buildings";

/** Fills its box. `ratio` is how wide that is for its height. */
export default function Building({ place, ratio }: { place: string; ratio: number }) {
  const w = Math.max(30, ratio * 100);
  const { walls, windows } = buildingOf(place, w);
  return (
    <svg viewBox={`0 0 ${w} 100`} preserveAspectRatio="none" aria-hidden>
      <path d={walls} className="walls" />
      <path d={windows} className="windows" />
    </svg>
  );
}
