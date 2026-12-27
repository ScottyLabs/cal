import { useAuth } from "~/context/AuthContext";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { endOf, saidYes, type Session } from "../../utils/session";
import type { EventPage } from "../../utils/types";
import { Fact } from "./Facts";
import { deadlineOf, spotsOf } from "./signUp";

/** How many go on this date. The page may be older than the answer of the person. */
function countOf(page: EventPage, session: Session) {
  if (page.going === null || !page.you) return page.going;
  return page.going + Number(session.going) - Number(page.you.going);
}

function Count({ page, session }: { page: EventPage; session: Session }) {
  const spots = spotsOf(page, session);
  if (spots) {
    const { taken, waiting, isFull } = spots;
    return (
      <b className="block font-semibold text-ink">
        {!isFull && `${taken} of ${spots.spots} spots taken`}
        {isFull && (waiting > 0 ? `Full, ${waiting} on the waitlist` : "Full")}
      </b>
    );
  }
  const going = countOf(page, session);
  if (!going) return null;
  return (
    <span className="block">
      <b className="font-semibold">{going} going</b>
      {!!page.first_time && `, ${page.first_time} first-timer${page.first_time === 1 ? "" : "s"}`}
    </span>
  );
}

/** How many people come, until when they can sign up, and whether anyone can find it. */
export default function Coming({ page, session }: { page: EventPage; session: Session }) {
  const { dbUser } = useAuth();
  const isOver = endOf(session) < new Date();
  // Its hosts have the guest list, which counts them. Site admins do not see that.
  const hasList = page.guest_list && page.can_edit && !dbUser?.is_site_admin;
  const isCounted = !isOver && !hasList && (page.spots !== null || !!countOf(page, session));
  const deadline = deadlineOf(page);
  const isUnlisted = page.can_edit && !page.is_listed;
  const isAsked = !isOver && !hasList && !saidYes(session) && deadline && !deadline.isPast;
  if (!isCounted && !isAsked && !isUnlisted) return null;
  return (
    <Fact icon="people">
      {isCounted && <Count page={page} session={session} />}
      {isAsked && (
        <span className="block">
          Sign up by {formatDay(deadline.closes)}, {formatStart(deadline.closes)}
        </span>
      )}
      {isUnlisted && <span className="block">Only people with the link can see this</span>}
    </Fact>
  );
}
