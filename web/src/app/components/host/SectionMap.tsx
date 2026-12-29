import type { CSSProperties, MouseEvent } from "react";
import { useHostColor } from "../../hooks/useHostColor";
import {
  type Busy,
  type CourseWeek,
  dayName,
  type HelpOnDay,
  type OnDay,
  openHelp,
  type Slot,
  timesOf,
  WEEKDAYS,
} from "../../utils/courseWeek";
import { campusNow } from "../../utils/clock";
import { formatMinutes } from "../../utils/dateService";
import { addDays, dayKey } from "../../utils/days";
import { inLanes, meet } from "../../utils/lanes";
import { hostStyle } from "../../utils/orgColors";
import { haveLectures, sectionName, shortSection } from "../../utils/sections";
import OpenLink from "../OpenLink";
import HostWeek, { BusyTimes, hoursAround, placeAt, type Size } from "./HostWeek";

const WEEKEND = new Set(["SU", "SA"]);

/** Whether the person is in a section at that time. */
export type IsYours = (name: string, at: OnDay) => boolean;

type Props = {
  orgId: number;
  week: CourseWeek;
  size: Size;
  /** The Sunday of the week to draw, on a page. */
  sunday?: Date;
  isYours: IsYours;
  /** The courses each section overlaps, by its name. */
  overlaps: Map<string, string[]>;
  help: HelpOnDay[];
  /** "OH" */
  helpLabel: string;
  busy: Busy[];
  /** The one whose sections are listed under the map. */
  asked?: Slot;
  /** Whether there is something to say or to decide first. The others choose at once. */
  asks: (slot: Slot) => boolean;
  onPick: (slot: Slot, block: HTMLElement) => void;
  onPoint: (slot?: Slot) => void;
};

/** "Lec 1" and "A, B, C", or where there is less room "L1" and "A,B,C". At most so many `most`, then "A,B +22". */
function label(slot: Slot, isYours: IsYours, most: number, isShort: boolean) {
  const { sections } = slot;
  const short = (name: string) => (isShort ? shortSection(name) : name);
  const yours = sections.find(({ name }) => isYours(name, slot));
  if (yours) return short(yours.name);
  const names = sections.map(({ name }) => short(name));
  // Without a comma "E EE" reads as one word.
  const separator = isShort ? "," : ", ";
  if (names.length <= most) return names.join(separator);
  const shown = names.slice(0, most - 1);
  return `${shown.join(separator)} +${names.length - shown.length}`.trim();
}

/** "Lecture 2, Tue Thu 11 AM - 12:20 PM", or "Sections A, J, Fri 9 - 9:50 AM" with several. */
function fullLabel(
  { day, start, end, sections }: Slot,
  overlaps: Map<string, string[]>,
  hasLectures: boolean,
) {
  const [first] = sections;
  const names = sections.map(({ name }) => name).join(", ");
  const numbers = [...new Set(sections.flatMap(({ name }) => overlaps.get(name)!))];
  return [
    sections.length > 1
      ? `Sections ${names}, ${dayName(day)} ${formatMinutes(start, end)}`
      : `${sectionName(first!.name, hasLectures)}, ${timesOf(first!)}`,
    ...(numbers.length > 0 ? [`overlaps ${numbers.join(", ")}`] : []),
  ].join(", ");
}

/** Every section of a course in a week: those of the person solid, what overlaps their week gray, and a bracket while there is help. */
export default function SectionMap(props: Props) {
  const { orgId, week, size, sunday, help, helpLabel, busy } = props;
  const color = useHostColor()(orgId);
  const all = [...week.slots, ...help];
  const [earliest, latest] = size === "page" ? [9, 17] : [24, 0];
  const { from, to } = hoursAround(all, { from: earliest, to: latest });
  const today = dayKey(campusNow());

  return (
    <HostWeek
      size={size}
      from={from}
      to={to}
      style={hostStyle(color)}
      days={WEEKDAYS.filter(
        (day) => !WEEKEND.has(day) || all.some((other) => other.day === day),
      ).map((day) => {
        const date = sunday && addDays(sunday, WEEKDAYS.indexOf(day));
        const helpToday = help
          .filter((hours) => hours.day === day)
          .map((hours) => ({ ...hours, end: Math.min(hours.end, to * 60) }));
        return {
          name: dayName(day),
          date,
          isPast: date && dayKey(date) < today,
          children: (
            <>
              <BusyTimes
                busy={busy.filter((other) => other.day === day)}
                help={helpToday}
                from={from}
                to={to}
              />
              {inLanes(week.slots.filter((slot) => slot.day === day)).map(
                ({ item: slot, lane, lanes }) => (
                  <Block
                    key={`${slot.start} ${slot.sections[0]!.name}`}
                    {...props}
                    slot={slot}
                    most={Math.max(1, Math.floor((size === "page" ? 6 : 3) / lanes))}
                    style={placeAt(slot, from, {
                      "--lane": lane,
                      "--lanes": lanes,
                      "--help": helpToday.some((hours) => meet(hours, slot)) ? 1 : 0,
                    })}
                  />
                ),
              )}
              {helpToday.map((hours) => (
                <OpenLink
                  key={hours.start}
                  to={openHelp(hours)}
                  // Its line beside the week leads there too.
                  aria-hidden
                  tabIndex={-1}
                  title={formatMinutes(hours.start, hours.end)}
                  className="week-help"
                  style={placeAt(hours, from)}
                >
                  <span>{helpLabel}</span>
                </OpenLink>
              ))}
            </>
          ),
        };
      })}
    />
  );
}

type BlockProps = Props & {
  slot: Slot;
  /** How many sections it names. */
  most: number;
  style: CSSProperties;
};

function Block({
  slot,
  most,
  style,
  week,
  size,
  isYours: isIn,
  overlaps,
  asked,
  asks,
  onPick,
  onPoint,
}: BlockProps) {
  const { sections } = slot;
  const isYours = sections.some(({ name }) => isIn(name, slot));
  const isTaken = !isYours && sections.every(({ name }) => overlaps.get(name)!.length > 0);
  const className = `week-block ${isYours ? "is-yours" : ""} ${isTaken ? "is-taken" : ""}`;
  const short = label(slot, isIn, most, true);
  const content =
    size === "page" ? (
      <span className="week-label num">
        <span className="week-names">{label(slot, isIn, most, false)}</span>
        <span className="week-short">{short}</span>
      </span>
    ) : (
      <span>{short}</span>
    );
  const kind = week.kinds.find((other) => other.sections.includes(sections[0]!))!;
  const title = fullLabel(
    slot,
    overlaps,
    haveLectures(week.slots.flatMap((other) => other.sections)),
  );
  // The key says when the lecture is that everyone has.
  if (!kind.isChoice) {
    return (
      <div aria-hidden title={title} className={className} style={style}>
        {content}
      </div>
    );
  }
  // Each section is reached once, on the first of its days.
  const isFirst = sections.some(
    (section) => week.slots.find((other) => other.sections.includes(section)) === slot,
  );
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={isYours}
      aria-expanded={asks(slot) ? asked === slot : undefined}
      aria-hidden={!isFirst || undefined}
      tabIndex={isFirst ? undefined : -1}
      className={className}
      style={style}
      onClick={(e: MouseEvent<HTMLButtonElement>) => onPick(slot, e.currentTarget)}
      onMouseEnter={() => onPoint(slot)}
      onMouseLeave={() => onPoint()}
      onFocus={() => onPoint(slot)}
      onBlur={() => onPoint()}
    >
      {content}
    </button>
  );
}
