import { useHostColor } from "../../hooks/useHostColor";
import { useWalks } from "../../hooks/useWalks";
import { MAP } from "../../utils/campusMap";
import { campusNow } from "../../utils/clock";
import { type Place, whereOf } from "../../utils/places";
import { belongsTo, overAt, nameOf, type Session } from "../../utils/session";
import { walkFrom, walkTo } from "../../utils/walk";
import { Skeleton } from "../ui/States";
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
  const isOver = overAt(session) < campusNow();
  const walks = useWalks(!isOver && sessions.some(({ going }) => going));
  const color = useHostColor()(belongsTo(session));
  const building = place.building;
  const walk = isOver || !walks ? undefined : walkTo(session, sessions, walks);
  const isWalkLoading = !isOver && !walks && !!walkFrom(session, sessions);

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
        title="Map data from OpenStreetMap"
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
      {isWalkLoading && <Skeleton className="mb-0.5 mt-2.5 h-3.5 w-2/3" />}
      {walk && (
        <p className={`mt-2 break-words ${walk.isTooFar ? "text-now" : "text-muted"}`}>
          <b className={`font-semibold ${walk.isTooFar ? "" : "text-ink"}`}>
            {walk.minutes} min walk
          </b>
          {` from ${nameOf(walk.from)} in ${walk.start}`}
          {walk.isTooFar && `, ${walk.gap > 0 ? `${walk.gap} min break` : "no break"}`}
        </p>
      )}
    </div>
  );
}
