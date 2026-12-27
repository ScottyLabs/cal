import { useId, useState } from "react";
import Link from "next/link";
import { useSessions } from "~/context/CalendarContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useResource } from "../../hooks/useResource";
import { fetchPlans } from "../../utils/api/plans";
import { formatBlockHours, formatLongDay, formatStart } from "../../utils/calendarUtils";
import { campusNow, zoneCity } from "../../utils/clock";
import { zoneName } from "../../utils/dateService";
import { addDays, dayKey, fromKey, startOfWeek } from "../../utils/days";
import { type Draft, isTimed, timesOf } from "../../utils/draft";
import { moveDays } from "../../utils/recurrence";
import { planPath } from "../../utils/open";
import { newWhen } from "../../utils/plan";
import { endOf, hasHours, startOf } from "../../utils/session";
import { moveEndDate, moveEndTime, moveStart, setAllDay, type When } from "../../utils/when";
import WhenFields from "../plan/WhenFields";
import Icon from "../ui/Icon";
import { LINK } from "./Host";

const DAY = 24 * 60;

export const INPUT =
  "min-w-0 rounded-control bg-fill px-2 py-[7px] text-14 aria-[invalid=true]:shadow-invalid max-md:min-h-9 max-md:text-16 max-md:leading-5 max-md:[&::-webkit-calendar-picker-indicator]:hidden";

/** "Thursday, February 4, 6 - 7:30 PM", as the clocks there show it. */
function textOf(draft: Draft) {
  const { startDate, startTime, endDate, endTime, allDay, minutes } = draft.when;
  if (!isTimed(draft)) return "Add a date and time";
  const isThisYear = startDate.startsWith(String(campusNow().getFullYear()));
  const day = formatLongDay(fromKey(startDate)) + (isThisYear ? "" : `, ${startDate.slice(0, 4)}`);
  if (allDay) return startDate === endDate ? day : `${day} - ${formatLongDay(fromKey(endDate))}`;
  const [start, end] = [new Date(`${startDate}T${startTime}`), new Date(`${endDate}T${endTime}`)];
  if (minutes < DAY) return `${day}, ${formatBlockHours(start, end)}`;
  return `${day}, ${formatStart(start)} - ${formatLongDay(end)}, ${formatStart(end)}`;
}

/** What else is on campus then. */
function Others({ draft, eventId }: { draft: Draft; eventId?: number }) {
  const week = startOfWeek(fromKey(draft.when.startDate));
  const { sessions, loading, failed } = useSessions(dayKey(week), dayKey(addDays(week, 7)));
  if (loading || failed || draft.when.allDay) return null;
  const { start, end } = timesOf(draft);
  const same = sessions.filter(
    (session) =>
      session.kind === "event" &&
      session.event_id !== eventId &&
      hasHours(session) &&
      startOf(session) < end &&
      endOf(session) > start,
  );
  return (
    <span className="block text-muted">
      {same.length === 0
        ? "No other events at this time"
        : `Same time as ${same[0]!.title}${same.length > 1 ? ` and ${same.length - 1} more` : ""}`}
    </span>
  );
}

/** Those that the person made before and that have no time yet, for who lost the link. */
function OwnPlans() {
  const { data = [] } = useResource(fetchPlans, "");
  const own = data.filter(({ is_yours: isYours }) => isYours);
  if (own.length === 0) return null;
  return (
    <ul
      aria-label="Events without a time"
      className="mt-3 divide-y divide-line border-y border-line"
    >
      {own.map(({ token, title, answers }) => (
        <li key={token}>
          <Link
            href={planPath(token)}
            className="flex gap-3 py-2 underline-offset-[3px] hover:underline max-md:py-2.5"
          >
            <span className="min-w-0 flex-1 truncate font-semibold">{title}</span>
            <span className="flex-shrink-0 text-muted">
              {answers === 0
                ? "No responses yet"
                : `${answers} response${answers === 1 ? "" : "s"}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

type Props = {
  draft: Draft;
  eventId?: number;
  error?: string;
  onChange: (change: Partial<Draft>) => void;
};

/** When it is, in words. They open the fields, which a phone always shows. A new event can ask people when they are free instead. */
export default function DraftWhen({ draft, eventId, error, onChange }: Props) {
  const isMobile = useIsMobile();
  const id = useId();
  const { when, find, timeZone, repeat } = draft;
  // What was asked about stays while someone looks at the other way.
  const [asked, setAsked] = useState(find ?? newWhen);
  const [isOpened, setIsOpened] = useState(false);
  const [endsLater, setEndsLater] = useState(when.endDateChosen);
  const isOpen = isMobile || isOpened || !!error;
  const isElsewhere =
    isTimed(draft) && zoneName(timesOf(draft).start, timeZone) !== zoneName(timesOf(draft).start);

  const move = (next: When) =>
    onChange({ when: next, repeat: repeat && moveDays(repeat, when.startDate, next.startDate) });
  const field = {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? id : undefined,
  } as const;
  const text = textOf(draft);

  const ways = (
    <div role="group" aria-label="When" className="mb-1.5 flex gap-4">
      {[
        { name: "Pick a time", isChosen: !find, choose: () => onChange({ find: undefined }) },
        { name: "Find a time", isChosen: !!find, choose: () => onChange({ find: asked }) },
      ].map(({ name, isChosen, choose }) => (
        <button
          key={name}
          type="button"
          aria-pressed={isChosen}
          className={`${LINK} aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:no-underline`}
          onClick={choose}
        >
          {name}
        </button>
      ))}
    </div>
  );
  if (find) {
    return (
      <div className="grid grid-cols-[22px_minmax(0,1fr)] items-start">
        <Icon name="clock" className="mt-px text-faint" />
        <div className="min-w-0">
          {ways}
          <WhenFields
            when={find}
            error={error}
            onChange={(next) => {
              setAsked(next);
              onChange({ find: next });
            }}
          />
          <OwnPlans />
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[22px_minmax(0,1fr)] items-start">
      <Icon name="clock" className="mt-px text-faint" />
      <div className="min-w-0">
        {!eventId && ways}
        {isMobile ? (
          <b className="block font-semibold">{text}</b>
        ) : (
          <button
            type="button"
            aria-expanded={isOpen}
            className="block rounded text-left font-semibold underline-offset-[3px] hover:underline"
            onClick={() => setIsOpened(!isOpened)}
          >
            {text}
          </button>
        )}
        {isOpen && (
          <>
            <div className="mb-2 mt-1.5 flex flex-wrap gap-2 md:[&>*]:flex-1 md:[&>[type=date]]:basis-full max-md:[&>*]:min-w-[86px] max-md:[&>*]:flex-1 max-md:[&>[type=date]]:min-w-[112px] max-md:[&>[type=date]]:flex-[1.25]">
              <input
                {...field}
                type="date"
                aria-label="Date"
                className={INPUT}
                value={when.startDate}
                onChange={(e) => move(moveStart(when, { startDate: e.target.value }))}
              />
              {!when.allDay && (
                <>
                  <input
                    {...field}
                    type="time"
                    aria-label="Start time"
                    className={INPUT}
                    value={when.startTime}
                    onChange={(e) => move(moveStart(when, { startTime: e.target.value }))}
                  />
                  <input
                    {...field}
                    type="time"
                    aria-label="End time"
                    className={INPUT}
                    value={when.endTime}
                    onChange={(e) => onChange({ when: moveEndTime(when, e.target.value) })}
                  />
                </>
              )}
            </div>
            {endsLater && (
              <label className="mb-2 flex items-center gap-2 text-muted">
                End date
                <input
                  {...field}
                  type="date"
                  className={`${INPUT} text-ink`}
                  min={when.startDate}
                  value={when.endDate}
                  onChange={(e) => onChange({ when: moveEndDate(when, e.target.value) })}
                />
              </label>
            )}
            <p className="mb-1.5 flex gap-4">
              <button
                type="button"
                className={`${LINK} max-md:h-9`}
                onClick={() => onChange({ when: setAllDay(when, !when.allDay) })}
              >
                {when.allDay ? "Add a time" : "All day"}
              </button>
              {!endsLater && (
                <button
                  type="button"
                  className={`${LINK} max-md:h-9`}
                  onClick={() => setEndsLater(true)}
                >
                  Add end date
                </button>
              )}
            </p>
          </>
        )}
        {error && (
          <p id={id} className="text-now">
            {error}
          </p>
        )}
        {!error && isTimed(draft) && !repeat?.goesOn && timesOf(draft).end < campusNow() && (
          <p className="text-now">This date has passed</p>
        )}
        {isElsewhere && <p className="text-muted">{zoneCity(timeZone)} time</p>}
        {isTimed(draft) && <Others draft={draft} eventId={eventId} />}
      </div>
    </div>
  );
}
