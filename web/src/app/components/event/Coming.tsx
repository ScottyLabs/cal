import { useState } from "react";
import { formatDay, formatMonthDay, formatStart } from "../../utils/calendarUtils";
import { siteOf } from "../../utils/links";
import { isOver, saidYes, type Session } from "../../utils/session";
import type { EventPage } from "../../utils/types";
import Fact from "../ui/Fact";
import { nameLink } from "../ui/links";
import Questions from "./Questions";
import { deadlineOf, spotsOf } from "./signUp";

/** How many go on this date. The page may be older than the answer of the person. */
function countOf(page: EventPage, session: Session) {
  if (page.going === null || !page.you || page.you.hosting) return page.going;
  return page.going + Number(session.going) - Number(page.you.going);
}

/** From so many on, it says that people come. */
const MANY = 10;

function Count({ page, session }: { page: EventPage; session: Session }) {
  const spots = spotsOf(page, session);
  if (spots) {
    const { taken, waiting, isFull } = spots;
    const isEarly = taken < MANY && taken < spots.spots / 5;
    return (
      <b className="block font-semibold text-ink">
        {/* "0 of 200 spots taken" speaks against going. */}
        {!isFull && (isEarly ? `${spots.spots} spots` : `${taken} of ${spots.spots} spots taken`)}
        {isFull && (waiting > 0 ? `Full, ${waiting} on the waitlist` : "Full")}
      </b>
    );
  }
  const going = countOf(page, session);
  if (!going) return null;
  return (
    <span className="block">
      <b className="font-semibold">{going} going</b>
      {!!page.first_time && page.first_time < going && `, ${page.first_time} for the first time`}
    </span>
  );
}

/** How many people come, until when they can sign up, and whether anyone can find it. Its hosts have the guest list, which counts them. Site admins do not see that. */
export default function Coming({ page, session }: { page: EventPage; session: Session }) {
  const hasList = page.guest_list && !!page.you?.hosting;
  const isCounted =
    !isOver(session) && !hasList && (page.spots !== null || !!countOf(page, session));
  const deadline = deadlineOf(page);
  // Others have it as their main button.
  const link = !isOver(session) && page.you?.hosting && page.signup_url;
  const isUnlisted = page.can_edit && !page.is_listed;
  const isAsked =
    !isOver(session) && (hasList || !saidYes(session)) && deadline && !deadline.isPast;
  const [isPreview, setIsPreview] = useState(false);
  const questions = (hasList && page.questions) || [];
  if (!isCounted && !isAsked && !isUnlisted && !hasList && !link) return null;
  return (
    <Fact
      icon="people"
      title={
        hasList && (
          <>
            Sign-up required
            {questions.length > 0 && (
              <>
                ,{" "}
                <button type="button" className={nameLink} onClick={() => setIsPreview(true)}>
                  {questions.length} question{questions.length > 1 && "s"}
                </button>
              </>
            )}
          </>
        )
      }
    >
      {link && (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className={`${nameLink} block font-semibold text-ink`}
        >
          Sign up on {siteOf(link)}
        </a>
      )}
      {isCounted && <Count page={page} session={session} />}
      {isAsked && (
        <span className="block">
          {hasList ? "Until" : "Sign up by"} {formatDay(deadline.closes)},{" "}
          {formatStart(deadline.closes)}
        </span>
      )}
      {hasList && deadline?.isPast && (
        <span className="block">Sign-ups closed {formatMonthDay(deadline.closes)}</span>
      )}
      {isUnlisted && <span className="block">Only people with the link can see this</span>}
      {isPreview && (
        <Questions
          title="What guests are asked"
          submit="Done"
          questions={questions}
          first={{}}
          isEditing={false}
          onClose={() => setIsPreview(false)}
          onSubmit={async () => undefined}
        />
      )}
    </Fact>
  );
}
