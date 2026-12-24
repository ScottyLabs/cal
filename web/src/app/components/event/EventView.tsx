"use client";

import { useId, useState } from "react";
import { FiCheck } from "react-icons/fi";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useEventState } from "~/context/EventStateContext";
import { useResource } from "../../hooks/useResource";
import { fetchEvent, fetchTagsForEvent } from "../../utils/api/events";
import { formatBlockHours } from "../../utils/calendarUtils";
import { formatForViewer } from "../../utils/dateService";
import { addDays, dayKey, startOfWeek } from "../../utils/days";
import { useOpen } from "../../hooks/useOpen";
import { openHost, openOf } from "../../utils/open";
import { hasPage, isFromCatalog, plainText } from "../../utils/event";
import {
  endOf,
  keyOf,
  nameOf,
  otherTimes,
  overlapOf,
  type Session,
  startOf,
  titleOf,
} from "../../utils/session";
import { weekday } from "../calendar/DayNumber";
import FeedbackModal from "../FeedbackModal";
import LocationLink, { isPlace } from "../LocationLink";
import OpenLink from "../OpenLink";
import Button from "../ui/Button";
import { LoadError } from "../ui/States";

const CATALOG = "https://enr-apps.as.cmu.edu/open/SOC/SOCServlet/search";
const LINK = "underline decoration-line underline-offset-4 hover:decoration-current";
const SHOWN = 5;

/** What the calendar API leaves out: what it is about, and where that comes from. */
const loadDetails = async (id: string) => {
  if (!id) return undefined;
  const [event, tags] = await Promise.all([fetchEvent(Number(id)), fetchTagsForEvent(Number(id))]);
  return { event, tags };
};

function Going({ session }: { session: Session }) {
  const { go } = useCalendar();
  const { going, every, repeats, kind } = session;
  const [each, once] = repeats === "weekly" ? ["Every week", "week"] : ["Every time", "time"];

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1 text-[13px] text-muted">
      <Button
        variant={going ? "neutral" : "primary"}
        className="max-md:h-11 max-md:px-5"
        aria-pressed={going}
        onClick={() => void go({ session, going: !going })}
      >
        {going && <FiCheck aria-hidden size={15} />}
        {going ? "Going" : "Go"}
      </Button>
      {repeats && (going || every) && (
        <>
          <span className="px-1">
            {!every ? `This ${once}` : going ? each : `Not this ${once}`}
          </span>
          {!every && (
            <Button
              variant="quiet"
              className="ml-auto max-md:h-11"
              onClick={() => void go({ session, going: true, every: true })}
            >
              {each}
            </Button>
          )}
          {/* A class is left by choosing another section. */}
          {every && !going && kind !== "class" && (
            <Button
              variant="quiet"
              className="ml-auto max-md:h-11"
              onClick={() => void go({ session, going: false, every: true })}
            >
              Stop going
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function OtherTimes({ session, sessions }: { session: Session; sessions: Session[] }) {
  const { show } = useOpen();
  const { go, point } = useCalendar();
  const [all, setAll] = useState(false);
  const id = useId();
  const times = otherTimes(session, sessions);
  if (times.length === 0) return null;

  const move = (to: Session) => {
    if (session.going) void go({ session, going: false }, { session: to, going: true });
    point();
    show(openOf(to));
  };

  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="mb-1 mt-2 text-[13px] font-medium text-muted">
        Other times
      </h3>
      <ul className="-mx-2">
        {times.slice(0, all ? undefined : SHOWN).map(({ sessions: [first, ...rest], overlap }) => (
          <li key={first!.start + first!.end}>
            <button
              type="button"
              className="flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-fill max-md:py-3"
              onClick={() => move(first!)}
              onMouseEnter={() => point(first!)}
              onMouseLeave={() => point()}
              onFocus={() => point(first!)}
              onBlur={() => point()}
            >
              <span>
                {weekday(startOf(first!))}, {formatBlockHours(startOf(first!), endOf(first!))}
              </span>
              {overlap && <span className="truncate text-muted">overlaps {nameOf(overlap)}</span>}
              {first!.section && (
                <span className="ml-auto flex-shrink-0 text-muted">
                  {[first!, ...rest].map(({ section }) => section).join(", ")}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {!all && times.length > SHOWN && (
        <button
          type="button"
          className="-ml-2 rounded-lg px-2 py-1.5 text-[13px] text-muted hover:bg-fill max-md:py-3"
          onClick={() => setAll(true)}
        >
          {times.length - SHOWN} more
        </button>
      )}
    </section>
  );
}

/** What, who, when and where of anything on the calendar, whether the person goes, and when else it is. */
function Details({ session }: { session: Session }) {
  const { openUpdate } = useEventState();
  const isOwn = session.kind === "own";
  const week = startOfWeek(startOf(session));
  const { sessions } = useSessions(dayKey(week), dayKey(addDays(week, 7)));
  const { data, error, retry } = useResource(loadDetails, isOwn ? "" : String(session.event_id));
  const [reporting, setReporting] = useState(false);
  const overlap = session.going ? undefined : overlapOf(session, sessions);
  const isPast = endOf(session) < new Date();
  const event = data?.event;
  const about = event && !isFromCatalog(event) && event.description && plainText(event.description);

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-col gap-1 text-muted">
        <h2 className="mb-0.5 break-words pr-8 text-lg font-medium leading-snug text-ink">
          {titleOf(session)}
        </h2>
        <p>
          {isOwn ? (
            "Your Google Calendar"
          ) : (
            <OpenLink to={openHost(session)} className={`text-ink ${LINK}`}>
              {session.host}
            </OpenLink>
          )}
        </p>
        <p>{formatForViewer(session.start, session.end, session.timezone, session.all_day)}</p>
        {!isOwn && !isPlace(session.location) && session.kind === "class" ? (
          <p>Room not listed</p>
        ) : (
          session.location && (
            <p className="break-words">
              <LocationLink location={session.location} />
            </p>
          )
        )}
        {overlap && <p className="text-ink">Overlaps {titleOf(overlap)}</p>}
      </div>
      {about && <p className="max-h-36 overflow-y-auto whitespace-pre-line break-words">{about}</p>}
      {error && <LoadError onRetry={retry}>Could not load all details.</LoadError>}
      {!isOwn && !isPast && <Going session={session} />}
      {!isOwn && !isPast && <OtherTimes session={session} sessions={sessions} />}
      {event && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[13px] text-muted max-md:gap-y-3">
          {(hasPage(event) || isFromCatalog(event)) && (
            <a
              href={hasPage(event) ? event.source_url : CATALOG}
              target="_blank"
              rel="noopener noreferrer"
              className={LINK}
            >
              {hasPage(event)
                ? new URL(event.source_url!).hostname.replace(/^www\./, "")
                : "Schedule of Classes"}
            </a>
          )}
          {event.user_is_admin && (
            <button type="button" className={LINK} onClick={() => openUpdate(event, data.tags)}>
              Edit
            </button>
          )}
          <button type="button" className={LINK} onClick={() => setReporting(true)}>
            Report a mistake
          </button>
        </p>
      )}
      {reporting && (
        <FeedbackModal
          title="Report a mistake"
          about={`event ${session.event_id}, ${titleOf(session)}, ${session.day}`}
          onClose={() => setReporting(false)}
        />
      )}
    </div>
  );
}

type Props = { id: number; day?: string; size: "panel" | "page" };

/** One date of an event. */
export default function EventView({ id, size }: Props) {
  const { selected } = useCalendar();
  return (
    <div className={size === "page" ? "p-6" : ""}>
      {selected?.event_id === id && <Details key={keyOf(selected)} session={selected} />}
    </div>
  );
}
