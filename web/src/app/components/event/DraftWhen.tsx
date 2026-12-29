import { useId, useState } from "react";
import Link from "next/link";
import { useSessions } from "~/context/CalendarContext";
import { useDraft } from "~/context/DraftContext";
import { useData } from "../../data/useData";
import { fetchPlans } from "../../utils/api/plans";
import {
  formatBlockHours,
  formatLongDay,
  formatMonthDay,
  formatStart,
} from "../../utils/calendarUtils";
import { campusNow, zoneCity } from "../../utils/clock";
import { zoneName } from "../../utils/dateService";
import { addDays, dayKey, fromKey, startOfWeek } from "../../utils/days";
import { type Draft, isTimed, moveTo, timesOf } from "../../utils/draft";
import { planPath } from "../../utils/open";
import { newWhen } from "../../utils/plan";
import { overAt, hasHours, startOf, titleOf } from "../../utils/session";
import { moveEndDate, moveEndTime, moveStart, setAllDay, type When } from "../../utils/when";
import WhenFields from "../plan/WhenFields";
import { Rows } from "../ui/Row";
import WordInput from "../ui/WordInput";
import { quietLink } from "../ui/links";
import { BestTimes, FreeFollowers } from "./DraftFollowers";
import DraftLine, { describedBy, type LineState, Problem } from "./DraftLine";

const DAY = 24 * 60;

/** "Thursday, February 4, 6 - 7:30 PM", as the clocks there show it. */
function textOf(draft: Draft) {
  const { startDate, startTime, endDate, endTime, allDay, minutes } = draft.when;
  if (draft.find) {
    const [first, last] = [draft.find.first_day, draft.find.last_day];
    if (!first || !last) return "Find a time";
    return `Find a time, ${formatMonthDay(fromKey(first))} - ${formatMonthDay(fromKey(last))}`;
  }
  if (!isTimed(draft)) return "Add a date and time";
  const isThisYear = startDate.startsWith(String(campusNow().getFullYear()));
  const day = formatLongDay(fromKey(startDate)) + (isThisYear ? "" : `, ${startDate.slice(0, 4)}`);
  if (allDay) return startDate === endDate ? day : `${day} - ${formatLongDay(fromKey(endDate))}`;
  const [start, end] = [new Date(`${startDate}T${startTime}`), new Date(`${endDate}T${endTime}`)];
  if (minutes < DAY) return `${day}, ${formatBlockHours(start, end)}`;
  return `${day}, ${formatStart(start)} - ${formatLongDay(end)}, ${formatStart(end)}`;
}

/** What the person goes to then themselves, and what else is on campus. */
function Others({ draft, eventId }: { draft: Draft; eventId?: number }) {
  const week = startOfWeek(fromKey(draft.when.startDate));
  const { sessions, loading, failed } = useSessions(dayKey(week), dayKey(addDays(week, 7)));
  if (loading || failed || draft.when.allDay) return null;
  const { start, end } = timesOf(draft);
  const then = sessions.filter(
    (session) =>
      session.event_id !== eventId &&
      hasHours(session) &&
      startOf(session) < end &&
      overAt(session) > start,
  );
  const own = then.find(({ going, kind }) => going && kind !== "help");
  const same = then.filter((session) => session.kind === "event" && session !== own);
  return (
    <>
      {own && <p className="text-now">Overlaps {titleOf(own)}</p>}
      {same.length > 0 && (
        <p>
          {`Same time as ${same[0]!.title}${same.length > 1 ? ` and ${same.length - 1} more` : ""}`}
        </p>
      )}
      {!own && same.length === 0 && <p>No other events on campus at this time</p>}
    </>
  );
}

/** Those that the person made before and that have no time yet, for who lost the link. */
function OwnPlans() {
  const { data = [] } = useData("me/plans", fetchPlans);
  const own = data.filter(({ is_yours: isYours }) => isYours);
  if (own.length === 0) return null;
  return (
    <section className="mt-3.5">
      <h3 className="mb-1.5 text-12 text-faint">Waiting for responses</h3>
      <Rows>
        {own.map(({ token, title, answers }) => (
          <li key={token}>
            <Link
              href={planPath(token)}
              className="flex gap-3 rounded py-2 hover:text-ink max-md:py-2.5"
            >
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{title}</span>
              <span className="flex-shrink-0">
                {answers === 0
                  ? "No responses yet"
                  : `${answers} response${answers === 1 ? "" : "s"}`}
              </span>
            </Link>
          </li>
        ))}
      </Rows>
    </section>
  );
}

type TimeProps = {
  when: When;
  error: ReturnType<typeof describedBy>;
  /** The start takes the days that it repeats on along. */
  onMove: (when: When) => void;
  onChange: (when: When) => void;
  /** Whether it has an end date to choose. */
  isLonger: boolean;
  onLonger: () => void;
};

function TimeFields({ when, error, onMove, onChange, isLonger, onLonger }: TimeProps) {
  const { allDay, startDate, endDate } = when;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <WordInput
          {...error}
          type="date"
          label="Date"
          value={startDate}
          onChange={(e) => onMove(moveStart(when, { startDate: e.target.value }))}
        />
        {!allDay && (
          <WordInput
            {...error}
            type="time"
            label="Start time"
            value={when.startTime}
            onChange={(e) => onMove(moveStart(when, { startTime: e.target.value }))}
          />
        )}
        {(!allDay || isLonger) && (
          <span className="flex items-center gap-2">
            to
            {isLonger && (
              <WordInput
                {...error}
                type="date"
                label="End date"
                min={startDate}
                value={endDate}
                onChange={(e) => onChange(moveEndDate(when, e.target.value))}
              />
            )}
            {!allDay && (
              <WordInput
                {...error}
                type="time"
                label="End time"
                value={when.endTime}
                onChange={(e) => onChange(moveEndTime(when, e.target.value))}
              />
            )}
          </span>
        )}
      </div>
      <p className="mt-2.5 flex gap-4">
        <button
          type="button"
          className={quietLink}
          onClick={() => onChange(setAllDay(when, !allDay))}
        >
          {allDay ? "Add a time" : "All day"}
        </button>
        {!isLonger && (
          <button type="button" className={quietLink} onClick={onLonger}>
            Add end date
          </button>
        )}
      </p>
    </>
  );
}

type Props = {
  draft: Draft;
  /** As it is saved. */
  first: Draft;
  eventId?: number;
  /** One date of an event that repeats is edited. */
  isOneDate: boolean;
  error?: string;
  line: LineState;
  onChange: (change: Partial<Draft>) => void;
};

/** When it is, and how that fits others. A new event can ask people when they are free instead. */
export default function DraftWhen({
  draft,
  first,
  eventId,
  isOneDate,
  error,
  line,
  onChange,
}: Props) {
  const id = useId();
  const { block, freeTimes } = useDraft();
  const { when, find, timeZone, repeat } = draft;
  // What was asked about stays while someone looks at the other way.
  const [asked, setAsked] = useState(find ?? newWhen);
  const [isLonger, setIsLonger] = useState(false);
  const isSet = isTimed(draft);
  const isElsewhere =
    isSet && zoneName(timesOf(draft).start, timeZone) !== zoneName(timesOf(draft).start);

  return (
    <DraftLine
      {...line}
      icon="clock"
      label="When"
      text={textOf(draft)}
      isSet={isSet || !!find}
      notes={
        !find && (
          <>
            {isOneDate && <p>You're editing this date</p>}
            {isSet && !repeat?.goesOn && timesOf(draft).end < campusNow() && (
              <p className="text-now">This date has passed</p>
            )}
            {isElsewhere && <p>{zoneCity(timeZone)} time</p>}
            {isSet && <Others draft={draft} eventId={eventId} />}
            {freeTimes && block && <FreeFollowers times={freeTimes} start={block.start} />}
          </>
        )
      }
    >
      {find ? (
        <>
          <WhenFields
            when={find}
            error={error}
            onChange={(next) => {
              setAsked(next);
              onChange({ find: next });
            }}
          />
          <p className="mt-2.5">
            <button
              type="button"
              className={quietLink}
              onClick={() => onChange({ find: undefined })}
            >
              Pick a time instead
            </button>
          </p>
        </>
      ) : (
        <>
          <TimeFields
            when={when}
            error={describedBy(id, error)}
            onMove={(next) => onChange(moveTo(draft, first, next))}
            onChange={(next) => onChange({ when: next })}
            isLonger={isLonger || when.endDateChosen}
            onLonger={() => setIsLonger(true)}
          />
          <Problem id={id}>{error}</Problem>
          {freeTimes && block && (
            <BestTimes times={freeTimes} start={block.start} end={block.end} />
          )}
          {!eventId && (
            <div className="mt-3.5 border-t border-line pt-3">
              <b className="block font-semibold text-ink">Not sure when?</b>
              <button type="button" className={quietLink} onClick={() => onChange({ find: asked })}>
                Find a time with others
              </button>
            </div>
          )}
        </>
      )}
      {!eventId && <OwnPlans />}
    </DraftLine>
  );
}
