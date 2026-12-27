import { useHostColor } from "../../hooks/useHostColor";
import { useWalks } from "../../hooks/useWalks";
import { MAP } from "../../utils/campusMap";
import { campusNow } from "../../utils/clock";
import { type Place, whereOf } from "../../utils/places";
import { belongsTo, endOf, nameOf, type Session } from "../../utils/session";
import { walkTo } from "../../utils/walk";
import CampusMap from "./CampusMap";

export const isOnMap = ({ building }: Place) => !!building && building in MAP;

const NONE: Session[] = [];

type Props = {
  session: Session;
  /** What else is on that week, once that is known. */
  sessions?: Session[];
  isPage: boolean;
};

/** Where on campus an event is, and the walk from what the person goes to before it. */
export default function PlaceMap({ session, sessions = NONE, isPage }: Props) {
  const place = whereOf(session);
  const isOver = endOf(session) < campusNow();
  const walks = useWalks(!isOver && sessions.some(({ going }) => going));
  const color = useHostColor()(belongsTo(session));
  const building = place.building;
  const walk = isOver ? undefined : walkTo(session, sessions, walks);

  if (!building || !isOnMap(place)) return null;
  return (
    <div className="mt-[26px]">
      {/* The name of the place above it is the same link. */}
      <a
        href={place.href}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={-1}
        aria-hidden
        className="block overflow-hidden rounded bg-fill"
      >
        <CampusMap
          lit={{ [building]: color }}
          around={building}
          size={isPage ? [460, 190] : [320, 148]}
          withCodes
          className="!mt-0 block w-full"
        />
      </a>
      <p className="mt-2 flex justify-between gap-4 text-muted">
        {walk && (
          <span className={`min-w-0 break-words ${walk.isTooFar ? "text-now" : ""}`}>
            <b className={`font-semibold ${walk.isTooFar ? "" : "text-ink"}`}>
              {walk.minutes} min walk
            </b>
            {` from ${nameOf(walk.from)} in ${walk.start}`}
            {walk.isTooFar && `, ${walk.gap > 0 ? `${walk.gap} min break` : "no break"}`}
          </span>
        )}
        <a
          href={place.directions}
          target="_blank"
          rel="noopener noreferrer"
          className="tap ml-auto self-start font-medium underline-offset-[3px] hover:text-ink hover:underline"
          aria-label={`Directions to ${place.text}`}
        >
          Directions
        </a>
      </p>
    </div>
  );
}
