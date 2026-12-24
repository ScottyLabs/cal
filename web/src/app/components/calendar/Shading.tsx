import type { FreeTimes } from "../../utils/api/organizations";
import { useHostColor } from "../../hooks/useHostColor";
import { dayKey, daysFrom, fromKey } from "../../utils/days";
import { hostStyle } from "../../utils/orgColors";

/** How many followers are busy through a day: the further the shading reaches, the more of them. */
export default function Shading({ times, day }: { times: FreeTimes; day: Date }) {
  const color = useHostColor()(times.host);
  const index = daysFrom(fromKey(times.start), 7).findIndex((d) => dayKey(d) === dayKey(day));
  const busy = times.busy[index];
  if (!busy) return null;
  const edge = busy.map((count, slot) => `L${count} ${slot}L${count} ${slot + 1}`).join("");
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${times.followers} ${busy.length}`}
      preserveAspectRatio="none"
      className="shading"
      style={hostStyle(color)}
    >
      <path d={`M0 0${edge}L0 ${busy.length}Z`} />
    </svg>
  );
}
