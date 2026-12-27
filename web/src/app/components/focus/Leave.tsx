import type { CSSProperties } from "react";
import { useHostColor } from "../../hooks/useHostColor";
import { formatStart } from "../../utils/calendarUtils";
import { hostStyle } from "../../utils/orgColors";
import Building from "../skyline/Building";
import type { Stop } from "./stops";

type Props = {
  stop: Stop;
  now: Date;
  /** Where its building stands on the horizon, as a share of the width. The color comes from there. */
  from: number;
};

/** Time to go: the one moment that the screen asks for attention, in the color of where to go. */
export default function Leave({ stop, now, from }: Props) {
  const colorOf = useHostColor();
  const { name, place, start } = stop;
  const minutes = Math.ceil((start.getTime() - now.getTime()) / 60_000);
  return (
    <main
      className={`focus-leave host-full ${name.length > 7 ? "is-long" : ""}`}
      style={{ ...hostStyle(colorOf(stop.host)), "--from": `${from}%` } as CSSProperties}
    >
      <p>
        <span>{place || "Time to leave"}</span>
        <span>{minutes} min</span>
      </p>
      <b>{name}</b>
      <div aria-hidden>
        <Building place={place} ratio={1.35} />
      </div>
      <p>{formatStart(start)}</p>
    </main>
  );
}
