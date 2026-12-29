import { type CSSProperties, type MouseEvent, useState } from "react";
import { useTheme } from "next-themes";
import { formatDay } from "../../utils/calendarUtils";
import { formatMinutes } from "../../utils/dateService";
import { fromKey } from "../../utils/days";
import { hostStyle, INKS } from "../../utils/orgColors";
import {
  type Block,
  blocksOn,
  daysOf,
  depthOf,
  freeAt,
  type Person,
  type PlanWhen,
  type Time,
  timeIn,
} from "../../utils/plan";
import Hours, { boxOf, moveFocus } from "./Hours";

/** With more days than this, there is no room for AM and PM. */
const ROOMY = 5;
/** The navy of the campus map. */
const NAVY = 5;
/** Shorter blocks, in minutes, are too low for their hours, for a large number, or for any. */
const [WITH_HOURS, LARGE, LOWEST] = [60, 45, 30];
const SMALL = "text-15 max-md:text-13";

type Props = {
  when: PlanWhen;
  people: Person[];
  /** Where the event would be. */
  chosen?: Time;
  onChoose: (time: Time) => void;
  /** What the pointer is over. */
  onPoint: (time?: Time) => void;
};

/** When everyone is free, as ink: the more people, the deeper. */
export default function FreeHours({ when, people, chosen, onChoose, onPoint }: Props) {
  const { resolvedTheme } = useTheme();
  const [at, setAt] = useState<string>();
  const days = daysOf(when);
  const blocks = new Map(days.map((day) => [day, blocksOn(day, people, when)]));
  const all = people.length;
  // One person is not a crowd: their own hours stay light.
  const most = Math.max(...[...blocks.values()].flat().map(({ free }) => free.length));
  const isAllPossible = all > 1 && most === all;
  const ink = INKS[resolvedTheme === "dark" ? "dark" : "light"][NAVY];

  const depth = (free: number) => (all < 2 ? free * 30 : depthOf(free, all, isAllPossible));
  const look = (free: number): CSSProperties =>
    depth(free) === 100
      ? { background: "var(--host)", color: "var(--on-host)" }
      : { background: `color-mix(in oklab, var(--host) ${depth(free)}%, rgb(var(--surface)))` };
  const hours = ({ from, to }: Time) => {
    const text = formatMinutes(from, to);
    return days.length > ROOMY ? text.replaceAll(/ [AP]M/g, "") : text;
  };
  const count = (free: number) => (free === all ? `All ${all}` : free);
  const said = ({ free, ...time }: Block) =>
    `${formatDay(fromKey(time.day))}, ${hours(time)}, ${free.length === all ? "everyone" : `${free.length} of ${all}`} free`;

  const keyOf = ({ day, from }: Time) => `${day}/${from}`;
  const keys = new Set([...blocks.values()].flat().map(keyOf));
  const current = at && keys.has(at) ? at : keyOf(blocks.get(days[0]!)![0]!);

  const choose = (e: MouseEvent<HTMLElement>, block: Block) => {
    const { top, height } = e.currentTarget.getBoundingClientRect();
    // The keyboard is nowhere in it.
    const share = e.detail === 0 ? 0 : (e.clientY - top) / height;
    onChoose(timeIn(block, block.from + share * (block.to - block.from), when));
  };

  return (
    <div className="contents" style={hostStyle(ink)}>
      <Hours when={when} label="When everyone is free" onKeyDown={moveFocus}>
        {(day) => {
          const here = chosen?.day === day ? chosen : undefined;
          const covered = (from: number) => here && here.from < from + LARGE && here.to >= from;
          return (
            <>
              {blocks.get(day)!.map((block) => {
                const { from, to, free } = block;
                const isAll = free.length === all;
                const isLarge = to - from >= LARGE;
                return (
                  <button
                    key={from}
                    type="button"
                    data-from={from}
                    data-to={to}
                    tabIndex={keyOf(block) === current ? 0 : -1}
                    aria-label={said(block)}
                    className={`absolute inset-x-0 flex flex-col items-start overflow-hidden border-b border-surface forced-colors:border px-2 text-left transition-[background-color] duration-300 focus-visible:z-[2] focus-visible:rounded max-md:px-1.5 ${isLarge ? "pt-[5px]" : "pt-[3px] max-md:pt-0.5"}`}
                    style={{ ...boxOf(when, from, to), ...look(free.length) }}
                    onFocus={() => setAt(keyOf(block))}
                    onClick={(e) => choose(e, block)}
                    onMouseEnter={() => onPoint(block)}
                    onMouseLeave={() => onPoint()}
                  >
                    {/* Of the short ones only the best, or there would be a number everywhere. */}
                    {all > 1 &&
                      to - from >= LOWEST &&
                      free.length >= (isLarge ? all / 2 : Math.max(2, most)) &&
                      !covered(from) && (
                        <>
                          <span
                            className={`num whitespace-nowrap leading-none ${isAll && isLarge ? "text-20 max-md:text-15" : isLarge ? "text-15" : SMALL} ${isAllPossible && !isAll ? "opacity-70" : ""}`}
                          >
                            {count(free.length)}
                          </span>
                          {isAll && to - from >= WITH_HOURS && days.length <= 7 && (
                            <WholeLine>{hours(block)}</WholeLine>
                          )}
                        </>
                      )}
                  </button>
                );
              })}
              {here && (
                <Chosen
                  when={when}
                  time={here}
                  look={look}
                  count={count}
                  hours={hours}
                  people={people}
                />
              )}
            </>
          );
        }}
      </Hours>
    </div>
  );
}

/** All of it or nothing: without room it goes to a second line, which is hidden. The hours are at the side too. */
const WholeLine = ({ children }: { children: string }) => (
  <span className="mt-[3px] flex h-4 w-full flex-wrap overflow-hidden text-12 leading-4 max-md:hidden">
    <span className="h-4" />
    <span className="whitespace-nowrap">{children}</span>
  </span>
);

type ChosenProps = {
  when: PlanWhen;
  time: Time;
  people: Person[];
  look: (free: number) => CSSProperties;
  count: (free: number) => string | number;
  hours: (time: Time) => string;
};

function Chosen({ when, time, people, look, count, hours }: ChosenProps) {
  const free = freeAt(people, time).length;
  const isLarge = time.to - time.from >= LARGE;
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-x-0 z-[1] overflow-hidden rounded px-2 forced-colors:border-4 ${isLarge ? "pt-[5px]" : "pt-[3px] max-md:pt-0.5"} shadow-[0_0_0_2.5px_rgb(var(--surface)),0_0_0_5px_rgb(var(--ink))] max-md:px-1.5`}
      style={{ ...boxOf(when, time.from, time.to), ...look(free) }}
    >
      <p
        className={`num whitespace-nowrap leading-none ${isLarge ? "text-20 max-md:text-15" : SMALL}`}
      >
        {count(free)}
      </p>
      {time.to - time.from >= WITH_HOURS && daysOf(when).length <= 7 && (
        <WholeLine>{hours(time)}</WholeLine>
      )}
    </div>
  );
}
