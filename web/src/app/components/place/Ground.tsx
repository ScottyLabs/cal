import { FIELDS, LAWNS, PATHS, ROADS } from "../../utils/campusGround";

/** Streets, lawns and paths, under the buildings. Its colors are in campus.css. */
export default function Ground() {
  return (
    <g className="pointer-events-none" strokeLinecap="round" strokeLinejoin="round">
      <path d={LAWNS} fill="var(--lawn)" />
      <path d={FIELDS} fill="var(--field)" />
      <path d={PATHS} fill="none" stroke="var(--path)" strokeWidth={1.6} />
      {ROADS.map(({ width, path }) => (
        <path key={width} d={path} fill="none" stroke="var(--road)" strokeWidth={width} />
      ))}
    </g>
  );
}
