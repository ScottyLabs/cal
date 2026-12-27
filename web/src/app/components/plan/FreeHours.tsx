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

/** The navy of the campus map. */
const NAVY = 5;
/** Shorter blocks, in minutes, have no room for their number, or not for their hours. */
const [WITH_COUNT, WITH_HOURS] = [45, 60];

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
  const isAllPossible =
    all > 1 && [...blocks.values()].flat().some(({ free }) => free.length === all);
  const ink = INKS[resolvedTheme === "dark" ? "dark" : "light"][NAVY]!;

  const depth = (free: number) => (all === 1 ? free * 30 : depthOf(free, all, isAllPossible));
  const look = (free: number): CSSProperties =>
    depth(free) === 100
      ? { background: "var(--host)", color: "var(--on-host)" }
      : { background: `color-mix(in oklab, var(--host) ${depth(free)}%, rgb(var(--surface)))` };
  const count = (free: number) => (free === all ? `All ${all}` : free);
  const said = ({ free, ...time }: Block) =>
    `${formatDay(fromKey(time.day))}, ${formatMinutes(time.from, time.to)}, ${free.length === all ? "everyone" : `${free.length} of ${all}`} free`;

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
    <div className="h-full" style={hostStyle(ink)}>
      <Hours when={when} label="When everyone is free" onKeyDown={moveFocus}>
        {(day) => {
          const here = chosen?.day === day ? chosen : undefined;
          const covered = (from: number) => here && here.from < from + 45 && here.to > from;
          return (
            <>
              {blocks.get(day)!.map((block) => {
                const { from, to, free } = block;
                const isAll = free.length === all;
                return (
                  <button
                    key={from}
                    type="button"
                    data-from={from}
                    data-to={to}
                    tabIndex={keyOf(block) === current ? 0 : -1}
                    aria-label={said(block)}
                    className="absolute inset-x-0 flex flex-col items-start overflow-hidden border-b border-surface px-2 pt-[5px] text-left transition-[background-color] duration-300 focus-visible:z-[2] focus-visible:rounded max-md:px-1.5"
                    style={{ ...boxOf(when, from, to), ...look(free.length) }}
                    onFocus={() => setAt(keyOf(block))}
                    onClick={(e) => choose(e, block)}
                    onMouseEnter={() => onPoint(block)}
                    onMouseLeave={() => onPoint()}
                  >
                    {all > 1 &&
                      to - from >= WITH_COUNT &&
                      free.length >= all / 2 &&
                      !covered(from) && (
                        <>
                          <span
                            className={`num whitespace-nowrap leading-none ${isAll ? "text-20 max-md:text-15" : `text-15 ${isAllPossible ? "opacity-70" : ""}`}`}
                          >
                            {count(free.length)}
                          </span>
                          {isAll && to - from >= WITH_HOURS && days.length <= 7 && (
                            <span className="mt-[3px] whitespace-nowrap text-12 leading-4 max-md:hidden">
                              {formatMinutes(from, to)}
                            </span>
                          )}
                        </>
                      )}
                  </button>
                );
              })}
              {here && <Chosen when={when} time={here} look={look} count={count} people={people} />}
            </>
          );
        }}
      </Hours>
    </div>
  );
}

type ChosenProps = {
  when: PlanWhen;
  time: Time;
  people: Person[];
  look: (free: number) => CSSProperties;
  count: (free: number) => string | number;
};

function Chosen({ when, time, people, look, count }: ChosenProps) {
  const free = freeAt(people, time).length;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 z-[1] overflow-hidden rounded px-2 pt-[5px] shadow-[0_0_0_2.5px_rgb(var(--surface)),0_0_0_5px_rgb(var(--ink))] max-md:px-1.5"
      style={{ ...boxOf(when, time.from, time.to), ...look(free) }}
    >
      <p className="num whitespace-nowrap text-20 leading-none max-md:text-15">{count(free)}</p>
      {time.to - time.from >= WITH_HOURS && (
        <p className="mt-[3px] whitespace-nowrap text-12 leading-4 max-md:hidden">
          {formatMinutes(time.from, time.to)}
        </p>
      )}
    </div>
  );
}
