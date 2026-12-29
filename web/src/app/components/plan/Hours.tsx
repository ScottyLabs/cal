import type { KeyboardEvent, ReactNode, Ref } from "react";
import { useIsMobile } from "../../hooks/useIsMobile";
import { fromKey } from "../../utils/days";
import { daysOf, isWeekly, type PlanWhen } from "../../utils/plan";
import { DayOfWeek, weekday } from "../calendar/DayNumber";
import { formatHour } from "../../utils/dateService";

/** How high an hour is at least. */
const HOUR = "[--hour:36px] md:[--hour:46px]";
const LOW = "[--hour:24px]";
const WEEK = 7;
/** With more days than this on a large phone, on another one, or than a week elsewhere, a day has its name below its number. */
const [ROOMY, NARROW] = [5, 4];
const LARGE_PHONE = 430;

/** Where hours of a day are drawn. */
export function boxOf(when: PlanWhen, from: number, to: number) {
  const share = (minutes: number) => `${(minutes / (when.day_end - when.day_start)) * 100}%`;
  return { top: share(from - when.day_start), height: share(to - from) };
}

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
  /** With nothing to read in them, so that all of them are in sight. */
  isLow?: boolean;
  children: (day: string) => ReactNode;
};

/** The days that are asked about beside each other, with their hours. On a narrow screen many of them scroll sideways. */
export default function Hours({ when, label, ref, onKeyDown, isLow, children }: Props) {
  const days = daysOf(when);
  const isPhone = useIsMobile();
  const isNarrow = useIsMobile(LARGE_PHONE);
  // A date would say that it is only on that day.
  const isEvery = isWeekly(when) && days.length <= WEEK;
  const isRoomy =
    isEvery ||
    days.length <= (isNarrow ? NARROW : isPhone ? ROOMY : WEEK);
  const { day_start: start, day_end: end } = when;
  const step = end - start > 8 * 60 ? 120 : 60;
  const hours = Array.from({ length: (24 * 60) / step + 1 }, (_, i) => i * step).filter(
    (at) => at >= start && at <= end,
  );
  const head = isRoomy ? "h-[29px]" : "h-[39px]";

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className={`${isLow ? LOW : HOUR} no-scrollbar relative h-full overflow-auto`}
      onKeyDown={onKeyDown}
    >
      <div className="flex min-h-full pb-2 pr-[5px]">
        <div
          aria-hidden
          className="sticky left-0 z-[3] flex w-[39px] flex-shrink-0 flex-col bg-surface"
        >
          <div className={`${head} sticky top-0 z-[1] mb-[5px] flex-shrink-0 bg-surface`} />
          <div className="relative flex-1 text-11 text-faint">
            {hours.map((at) => (
              <span
                key={at}
                className="absolute right-1 -translate-y-1/2 whitespace-nowrap leading-3"
                style={{ top: boxOf(when, at, at).top }}
              >
                {formatHour(at)}
              </span>
            ))}
          </div>
        </div>
        <div
          className={`flex min-w-0 flex-1 pl-[5px] ${isRoomy ? "gap-2 max-md:gap-1.5" : "gap-1"}`}
        >
          {days.map((day) => (
            <div
              key={day}
              data-day={day}
              className={`flex flex-1 flex-col ${days.length <= WEEK ? "min-w-[40px]" : "min-w-[46px]"}`}
            >
              <div
                className={`${head} sticky top-0 z-[2] mb-[5px] flex-shrink-0 whitespace-nowrap bg-surface shadow-[-5px_0_0_rgb(var(--surface)),5px_0_0_rgb(var(--surface))]`}
              >
                {isEvery ? (
                  <span className="text-muted">{weekday(fromKey(day))}</span>
                ) : (
                  <DayOfWeek date={fromKey(day)} isUnder={!isRoomy} />
                )}
              </div>
              <div
                className="relative flex-1 border-t border-line"
                style={{ minHeight: `calc(${(end - start) / 60} * var(--hour))` }}
              >
                {children(day)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
