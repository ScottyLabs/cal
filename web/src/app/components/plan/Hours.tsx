import type { KeyboardEvent, ReactNode, Ref } from "react";
import { formatStart } from "../../utils/calendarUtils";
import { fromKey, timeOn } from "../../utils/days";
import { daysOf, type PlanWhen } from "../../utils/plan";
import { isToday, weekday } from "../calendar/DayNumber";

/** How high an hour is at least. */
const HOUR = "[--hour:36px] md:[--hour:44px]";
/** With more days than this, a day has its name below its number. */
const ROOMY = 7;

/** Where hours of a day are drawn. */
export function boxOf(when: PlanWhen, from: number, to: number) {
  const share = (minutes: number) => `${(minutes / (when.day_end - when.day_start)) * 100}%`;
  return { top: share(from - when.day_start), height: share(to - from) };
}

const clock = (minutes: number) => formatStart(timeOn(new Date(), minutes));

/** Moves the keyboard between the buttons of the days: up and down in time, left and right to the next day. Each says its `data-from` and `data-to`. Gives the button it went to. */
export function moveFocus(e: KeyboardEvent<HTMLElement>) {
  const button = (e.target as Element).closest<HTMLElement>("button[data-from]");
  if (!button) return;
  const day = button.closest("[data-day]")!;
  let next: Element | null | undefined;
  if (e.key === "ArrowUp") next = button.previousElementSibling;
  if (e.key === "ArrowDown") next = button.nextElementSibling;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    const beside = e.key === "ArrowLeft" ? day.previousElementSibling : day.nextElementSibling;
    const at = Number(button.dataset.from);
    next = [...(beside?.querySelectorAll<HTMLElement>("button[data-from]") ?? [])].find(
      ({ dataset }) => Number(dataset.to) > at,
    );
  }
  if (!e.key.startsWith("Arrow")) return;
  e.preventDefault();
  if (!(next instanceof HTMLElement) || !next.dataset.from) return;
  next.focus();
  return next;
}

type Props = {
  when: PlanWhen;
  label?: string;
  ref?: Ref<HTMLDivElement>;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  children: (day: string) => ReactNode;
};

/** The days that are asked about beside each other, with their hours. On a narrow screen many of them scroll sideways. */
export default function Hours({ when, label, ref, onKeyDown, children }: Props) {
  const days = daysOf(when);
  const isRoomy = days.length <= ROOMY;
  const { day_start: start, day_end: end } = when;
  const step = end - start > 8 * 60 ? 120 : 60;
  const hours = Array.from({ length: (24 * 60) / step + 1 }, (_, i) => i * step).filter(
    (at) => at >= start && at <= end,
  );
  const head = isRoomy ? "h-[34px]" : "h-[44px]";

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className={`${HOUR} no-scrollbar flex h-full overflow-x-auto pb-2 pr-[5px]`}
      onKeyDown={onKeyDown}
    >
      <div
        aria-hidden
        className="sticky left-0 z-[3] flex w-[39px] flex-shrink-0 flex-col bg-surface"
      >
        <div className={`${head} flex-shrink-0`} />
        <div className="relative flex-1 text-11 text-faint">
          {hours.map((at) => (
            <span
              key={at}
              className="absolute right-1 -translate-y-1/2 whitespace-nowrap leading-3"
              style={{ top: boxOf(when, at, at).top }}
            >
              {clock(at)}
            </span>
          ))}
        </div>
      </div>
      <div className={`flex min-w-0 flex-1 pl-[5px] ${isRoomy ? "gap-2 max-md:gap-1.5" : "gap-1"}`}>
        {days.map((day) => {
          const date = fromKey(day);
          return (
            <div
              key={day}
              data-day={day}
              className={`flex flex-1 flex-col ${isRoomy ? "min-w-[42px]" : "min-w-[46px]"}`}
            >
              <p
                className={`${head} flex-shrink-0 whitespace-nowrap ${isToday(date) ? "text-now" : ""} ${isRoomy ? "max-xl:tracking-tight" : "leading-[18px]"}`}
              >
                <b className="num text-20">{date.getDate()}</b>
                {isRoomy ? " " : <br />}
                <span className={isToday(date) ? "" : "text-muted"}>{weekday(date)}</span>
              </p>
              <div
                className="relative flex-1 border-t border-line"
                style={{ minHeight: `calc(${(end - start) / 60} * var(--hour))` }}
              >
                {children(day)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
