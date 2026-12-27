import { useSchedule } from "~/context/ScheduleContext";
import FollowButton from "@components/FollowButton";
import { ClubLogo } from "@components/host/HostMark";
import OpenLink from "@components/OpenLink";
import { dayName, formatDay, formatStart } from "../utils/calendarUtils";
import { campusNow } from "../utils/clock";
import { dayKey, fromKey, isThisWeek } from "../utils/days";
import { startsAt } from "../utils/meetings";
import type { ClubListing } from "../utils/types";

type Next = NonNullable<ClubListing["next"]>;

/** "Saturday, 5 PM", or "Now" while it is on. */
function nextText(next: Next) {
  const start = startsAt(next);
  const now = campusNow();
  const today = fromKey(dayKey(now));
  if (next.is_all_day ? start < today : start <= now) return "Now";
  const day = isThisWeek(start) ? dayName(start, now) : formatDay(start);
  return next.is_all_day ? day : `${day}, ${formatStart(start)}`;
}

type Props = { club: ClubListing; isOpen: boolean };

export default function ClubRow({ club: { id, name, logo, next, about }, isOpen }: Props) {
  const { followed } = useSchedule();
  return (
    <li className="relative grid grid-cols-[54px_minmax(0,1fr)] gap-x-3.5 border-t border-line py-[15px]">
      <ClubLogo id={id} name={name} logo={logo} size={54} />
      <OpenLink
        to={{ kind: "club", id }}
        aria-current={isOpen}
        className="min-w-0 break-words rounded text-13 leading-4 after:absolute after:inset-0 max-md:text-14 max-md:leading-[18px]"
      >
        <span
          className={`line-clamp-3 text-14 font-semibold leading-[17px] ${followed.has(id) ? "pr-[74px]" : "pr-[58px]"} max-md:text-15 max-md:leading-[19px] ${isOpen ? "underline underline-offset-[3px]" : ""}`}
        >
          {name}
        </span>
        {next && (
          <span
            className={`block leading-[18px] ${nextText(next) === "Now" ? "font-semibold text-now" : isThisWeek(startsAt(next)) ? "font-semibold text-ink" : "text-faint"}`}
          >
            {nextText(next)}
          </span>
        )}
        {about && <span className="mt-[3px] line-clamp-2 text-muted">{about}</span>}
      </OpenLink>
      <div className="absolute right-0 top-[17px]">
        <FollowButton orgId={id} name={name} />
      </div>
    </li>
  );
}
