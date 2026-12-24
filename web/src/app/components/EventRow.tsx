"use client";

import type { ReactNode } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { formatDay } from "../utils/calendarUtils";
import { openOf } from "../utils/open";
import { placeText } from "../utils/places";
import { endOf, hasHours, keyOf, nameOf, type Session, startOf, titleOf } from "../utils/session";
import OpenLink from "./OpenLink";
import { buttonClass } from "./ui/Button";

/** 36px on phones, with 4px more to touch above and below. */
const PILL =
  "relative flex h-[29px] flex-shrink-0 items-center whitespace-nowrap rounded-full text-[12.5px] font-semibold transition-colors before:absolute before:inset-x-0 before:-inset-y-1 max-md:h-9 max-md:text-sm";
const OPEN =
  "px-[13px] shadow-[inset_0_0_0_1px_rgb(var(--ink)/0.17)] hover:bg-ink hover:text-surface max-md:px-[17px]";

type GoButtonProps = {
  session: Session;
  name: string;
  /** Not going to this one any more, as with another section for a week. */
  insteadOf?: Session;
  /** On a page, where it is the action beside the week. */
  isLarge?: boolean;
};

/** Goes to this date, or not. With a guest list, the event says first that the host sees who comes. */
export function GoButton({ session, name, insteadOf, isLarge = false }: GoButtonProps) {
  const { go } = useCalendar();
  const when = formatDay(startOf(session));
  const look = isLarge
    ? buttonClass({ variant: session.going ? "neutral" : "outline" })
    : `${PILL} ${session.going ? "px-1" : OPEN}`;
  if (session.guest_list && !session.going) {
    return (
      <OpenLink to={openOf(session)} aria-label={`Sign up for ${name}, ${when}`} className={look}>
        Sign up
      </OpenLink>
    );
  }
  return (
    <button
      type="button"
      className={look}
      aria-pressed={session.going}
      aria-label={`${session.going ? "Going to" : "Go to"} ${name}, ${when}`}
      onClick={() =>
        void go(...(insteadOf ? [{ session: insteadOf, going: false }] : []), {
          session,
          going: !session.going,
        })
      }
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

type Props = {
  session: Session;
  /** What tells the rows apart: the time under a day, the day on the page of a host. */
  label?: string;
  title?: string;
  /** Under the title. Its host and place when left out. */
  children?: ReactNode;
  /** What the person goes to at that time. */
  overlap?: Session;
  insteadOf?: Session;
  /** Off where the calendar would not show it afterwards. */
  canGo?: boolean;
};

/** One date of an event in a list. Pointing at it shows it on the calendar, and opening it opens its card. */
export default function EventRow({
  session,
  label,
  title,
  children,
  overlap,
  insteadOf,
  canGo = true,
}: Props) {
  const { point, pointed, selected } = useCalendar();
  const name = title ?? titleOf(session);
  const key = keyOf(session);
  const lastDay = lastDayOf(session);
  const isOpen = pointed.includes(key) || (selected && keyOf(selected) === key);

  return (
    <li
      className="flex"
      onMouseEnter={() => point(session)}
      onMouseLeave={() => point()}
      onFocus={() => point(session)}
      onBlur={() => point()}
    >
      {label && (
        <span className="w-[46px] flex-shrink-0 whitespace-pre-line pt-[9px] text-xs leading-[18px] text-faint [font-stretch:90%]">
          {label}
        </span>
      )}
      <div
        className={`flex min-w-0 flex-1 items-center gap-[11px] rounded-[5px] ${isOpen ? "bg-fill" : "hover:bg-fill"}`}
      >
        <OpenLink
          to={openOf(session)}
          data-keys={key}
          className="min-w-0 flex-1 break-words rounded-[5px] py-2 pl-2.5 text-[12.5px] leading-4 text-muted max-md:text-[13.5px] max-md:leading-[17px]"
        >
          <span className="block text-[13.5px] font-semibold leading-[17px] text-ink max-md:text-[15px] max-md:leading-[18px]">
            {name}
          </span>
          {children ?? [session.host, placeText(session.location)].filter(Boolean).join(", ")}
          {lastDay && <span className="block">Until {lastDay}</span>}
          {overlap && <span className="block text-now">Overlaps {nameOf(overlap)}</span>}
        </OpenLink>
        {canGo && endOf(session) > new Date() && (
          <GoButton session={session} name={name} insteadOf={insteadOf} />
        )}
      </div>
    </li>
  );
}
