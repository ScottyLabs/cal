import type { CSSProperties } from "react";
import "~/styles/calendar.css";
import { useHostColor } from "../../hooks/useHostColor";
import { minutesOn, shareOfWeek } from "../../utils/days";
import { belongsTo, endOf, keyOf, type Session, startOf } from "../../utils/session";
import { during } from "./placement";

const [FROM, TO] = [8 * 60, 22 * 60];

type Props = { day: Date; sessions: Session[]; className?: string };

/** A day drawn small: when the person goes to something, from 8 to 10. */
export default function DayShape({ day, sessions, className = "h-[26px] w-[18px]" }: Props) {
  const colorOf = useHostColor();
  const share = (date: Date) =>
    (Math.min(TO, Math.max(FROM, minutesOn(day, date))) - FROM) / (TO - FROM);
  return (
    <span aria-hidden className={`relative block overflow-hidden ${className}`}>
      {during(sessions, day)
        .filter(({ going }) => going)
        .map((session) => {
          const top = share(startOf(session));
          return (
            <span
              key={keyOf(session)}
              className="day-shape absolute inset-x-0 min-h-0.5"
              style={
                {
                  "--at": shareOfWeek(startOf(session)),
                  top: `min(${top * 100}%, 100% - 2px)`,
                  height: `${(share(endOf(session)) - top) * 100}%`,
                  background: colorOf(belongsTo(session)),
                } as CSSProperties
              }
            />
          );
        })}
    </span>
  );
}
