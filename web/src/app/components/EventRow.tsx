"use client";

import type { ReactNode } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { formatDay } from "../utils/calendarUtils";
import { useOpen } from "../hooks/useOpen";
import { openOf } from "../utils/open";
import { placeText } from "../utils/places";
import { endOf, hasHours, keyOf, nameOf, type Session, startOf, titleOf } from "../utils/session";

type Props = {
  session: Session;
  /** What tells the rows apart: the time under a day, the day on the page of a host. */
  label?: string;
  title?: string;
  /** Under the title. Its host and place when left out. */
  children?: ReactNode;
  /** What the person goes to at that time. */
  overlap?: Session;
};

/** Of a button that goes to something. */
export const GO =
  "inline-flex h-[29px] flex-shrink-0 items-center rounded-full px-[13px] text-[12.5px] font-semibold shadow-[inset_0_0_0_1px_rgb(var(--ink)/0.17)] transition hover:bg-ink hover:text-surface max-md:h-9 max-md:px-[17px] max-md:text-sm";
const GOING = "flex-shrink-0 px-1 text-[12.5px] font-semibold max-md:h-9 max-md:text-sm";

/** Goes to this date, or not. */
export function GoButton({ session, name }: { session: Session; name: string }) {
  const { go } = useCalendar();
  return (
    <button
      type="button"
      className={session.going ? GOING : GO}
      aria-pressed={session.going}
      aria-label={`${session.going ? "Going to" : "Go to"} ${name}, ${formatDay(startOf(session))}`}
      onClick={() => void go({ session, going: !session.going })}
    >
      {session.going ? "Going" : "Go"}
    </button>
  );
}

/** Of an event that is not over on the day it starts. */
function lastDayOf(session: Session) {
  const last = formatDay(new Date(endOf(session).getTime() - 1));
  return !hasHours(session) && last !== formatDay(startOf(session)) ? last : undefined;
}

/** One date of an event in a list. Pointing at it shows it on the calendar, and opening it opens its card. */
export default function EventRow({ session, label, title, children, overlap }: Props) {
  const { show } = useOpen();
  const { point, pointed, selected } = useCalendar();
  const name = title ?? titleOf(session);
  const key = keyOf(session);
  const lastDay = lastDayOf(session);
  const isOpen = pointed.includes(key) || (selected && keyOf(selected) === key);

  return (
    <li
      className={`-mx-2 flex items-start gap-3 rounded-lg px-2 py-2 ${isOpen ? "bg-fill" : ""}`}
      onMouseEnter={() => point(session)}
      onMouseLeave={() => point()}
    >
      <button
        type="button"
        data-keys={key}
        className="group flex min-w-0 flex-1 items-start gap-3 rounded-md text-left"
        onClick={() => show(openOf(session))}
        onFocus={() => point(session)}
        onBlur={() => point()}
      >
        {label && (
          <span className="w-[70px] flex-shrink-0 pt-px text-[13px] leading-5 text-muted">
            {label}
          </span>
        )}
        <span className="min-w-0 flex-1 break-words text-[13px] leading-5 text-muted">
          <span className="block text-sm font-medium leading-5 text-ink group-hover:underline group-hover:underline-offset-2">
            {name}
          </span>
          {children ?? [session.host, placeText(session.location)].filter(Boolean).join(", ")}
          {lastDay && <span className="block">Until {lastDay}</span>}
          {overlap && <span className="block text-ink">Overlaps {nameOf(overlap)}</span>}
        </span>
      </button>
      {endOf(session) > new Date() && <GoButton session={session} name={name} />}
    </li>
  );
}
