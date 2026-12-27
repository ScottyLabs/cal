import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import { endOf, hasHours, type Session, startOf } from "../../utils/session";

/** What a poster of ours says on it, under one that the host made. */
export default function PosterText({ session }: { session: Session }) {
  const start = startOf(session);
  return (
    <span className="mt-[7px] block text-13 leading-4">
      <span className="line-clamp-2 break-words font-semibold text-ink">{session.title}</span>
      <span className="block text-muted">
        {formatDay(start)}
        {hasHours(session) && `, ${formatBlockHours(start, endOf(session))}`}
      </span>
    </span>
  );
}
