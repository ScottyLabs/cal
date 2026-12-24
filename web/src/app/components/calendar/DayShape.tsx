import { useHostColor } from "../../hooks/useHostColor";
import { minutesOn } from "../../utils/days";
import { belongsTo, endOf, keyOf, type Session, startOf } from "../../utils/session";
import { during } from "./placement";

const [FROM, TO] = [8 * 60, 22 * 60];

/** A day drawn small: when the person goes to something, from 8 to 10. */
export default function DayShape({ day, sessions }: { day: Date; sessions: Session[] }) {
  const colorOf = useHostColor();
  const share = (date: Date) =>
    (Math.min(TO, Math.max(FROM, minutesOn(day, date))) - FROM) / (TO - FROM);
  return (
    <span aria-hidden className="relative block h-[26px] w-[18px] overflow-hidden">
      {during(sessions, day)
        .filter(({ going }) => going)
        .map((session) => {
          const top = share(startOf(session));
          return (
            <span
              key={keyOf(session)}
              className="absolute inset-x-0 min-h-0.5"
              style={{
                top: `min(${top * 100}%, 100% - 2px)`,
                height: `${(share(endOf(session)) - top) * 100}%`,
                background: colorOf(belongsTo(session)),
              }}
            />
          );
        })}
    </span>
  );
}
