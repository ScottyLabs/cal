import type { ReactNode } from "react";
import { type Slot, WEEKDAYS } from "../../utils/courseWeek";
import { textOn } from "../../utils/orgColors";
import { buildingOf } from "../skyline/buildings";

/** All of them are 1200 by 630, and a chat shows them about a quarter as wide: what matters is large. */
const [WIDTH, HEIGHT] = [1200, 630];
const EDGE = 60;

type SheetProps = { paper: string; ink: string; children: ReactNode };

function Sheet({ paper, ink, children }: SheetProps) {
  return (
    <div
      style={{
        display: "flex",
        width: WIDTH,
        height: HEIGHT,
        background: paper,
        color: ink,
        fontFamily: "Archivo",
        fontWeight: 800,
      }}
    >
      {children}
    </div>
  );
}

/** As large as so many letters fit. */
const sizeFor = (text: string, steps: [letters: number, size: number][]) =>
  (steps.find(([letters]) => text.length <= letters) ?? steps.at(-1)!)[1];

type TitleProps = { left: number; top: number; width: number; size: number; children: string };

const Title = ({ left, top, width, size, children }: TitleProps) => (
  <div
    style={{
      position: "absolute",
      left,
      top,
      width,
      display: "block",
      lineClamp: 4,
      fontSize: size,
      lineHeight: 0.96,
      letterSpacing: "-0.025em",
    }}
  >
    {children}
  </div>
);

/** Some that people know, and how wide each stands. */
const SKYLINE: [place: string, width: number, color: string][] = [
  ["CFA 100", 300, "#c41230"],
  ["HH 100", 230, "#fdb515"],
  ["GHC 100", 400, "#043673"],
];
const TALL = 290;

/** For the front page, and every page without a picture of its own. */
export function FrontPoster() {
  const [paper, ink] = ["#f3ead2", "#16171a"];
  const all = SKYLINE.reduce((sum, [, width]) => sum + width, 0);
  const gap = (WIDTH - 2 * EDGE - all) / (SKYLINE.length - 1);
  return (
    <Sheet paper={paper} ink={ink}>
      <Title left={EDGE - 5} top={42} width={1130} size={124}>
        Everything happening at CMU
      </Title>
      <div
        style={{ position: "absolute", left: EDGE, bottom: 0, display: "flex", height: TALL, gap }}
      >
        {SKYLINE.map(([place, width, color]) => {
          const { walls, windows } = buildingOf(place, (width / TALL) * 100);
          return (
            <svg
              key={place}
              width={width}
              height={TALL}
              viewBox={`0 0 ${(width / TALL) * 100} 100`}
            >
              <path d={walls} fill={color} />
              <path d={windows} fill={paper} />
            </svg>
          );
        })}
      </div>
    </Sheet>
  );
}

/** Where the week of a course begins, from the top. */
const WEEK = 372;

type CourseProps = { number: string; name: string; color: string; slots: Slot[] };

/** Its number over its week: every section, Monday to Friday, and a weekend with something on it. */
export function CoursePoster({ number, name, color, slots }: CourseProps) {
  const ink = textOn(color);
  const [first, last] = [
    Math.min(9 * 60, ...slots.map(({ start }) => start)),
    Math.max(17 * 60, ...slots.map(({ end }) => end)),
  ];
  const high = HEIGHT - WEEK - 40;
  const y = (minutes: number) => ((minutes - first) / (last - first)) * high;
  const gap = 14;
  const days = WEEKDAYS.filter(
    (day) => !["SU", "SA"].includes(day) || slots.some((slot) => slot.day === day),
  );
  const column = (WIDTH - 2 * EDGE - (days.length - 1) * gap) / days.length;
  return (
    <Sheet paper={color} ink={ink}>
      <Title left={EDGE - 12} top={14} width={1140} size={290}>
        {number}
      </Title>
      <div
        style={{
          position: "absolute",
          left: EDGE,
          top: 296,
          width: WIDTH - 2 * EDGE,
          fontSize: sizeFor(name, [
            [40, 48],
            [90, 38],
          ]),
          letterSpacing: "-0.02em",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {name}
      </div>
      <svg
        width={WIDTH - 2 * EDGE}
        height={high}
        viewBox={`0 0 ${WIDTH - 2 * EDGE} ${high}`}
        style={{ position: "absolute", left: EDGE, top: WEEK }}
      >
        {days.map((day, i) => (
          <g key={day} transform={`translate(${i * (column + gap)} 0)`}>
            <rect width={column} height={high} fill={ink} opacity={0.12} />
            {slots
              .filter((slot) => slot.day === day)
              .map(({ start, end }) => (
                <rect
                  key={`${start}/${end}`}
                  y={y(start)}
                  width={column}
                  height={Math.max(5, y(end) - y(start) - 3)}
                  fill={ink}
                />
              ))}
          </g>
        ))}
      </svg>
    </Sheet>
  );
}

type ClubProps = {
  name: string;
  color: string;
  /** As a data URL. Without one it is the first letter. */
  logo?: string;
  letter: string;
  /** Its next event: "Trivia Night" and "Fri, Jan 29, 8 PM". */
  next?: [title: string, when: string];
};

const LOGO = 300;

/** A club is its logo, on its color, with what it holds next. */
export function ClubPoster({ name, color, logo, letter, next }: ClubProps) {
  const ink = textOn(color);
  const left = EDGE + LOGO + 50;
  return (
    <Sheet paper={color} ink={ink}>
      <div
        style={{
          position: "absolute",
          left: EDGE,
          top: EDGE,
          width: LOGO,
          height: LOGO,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          borderRadius: LOGO * 0.22,
          background: logo ? "#ffffff" : ink,
          color,
          fontSize: 190,
        }}
      >
        {logo ? (
          <img src={logo} alt="" width={LOGO} height={LOGO} style={{ objectFit: "contain" }} />
        ) : (
          letter
        )}
      </div>
      <Title
        left={left}
        top={next ? EDGE - 8 : EDGE + 10}
        width={WIDTH - left - 40}
        size={sizeFor(name, [
          [6, 250],
          [12, 150],
          [30, 108],
          [55, 82],
          [200, 60],
        ])}
      >
        {name}
      </Title>
      {next && (
        <div
          style={{
            position: "absolute",
            left: EDGE,
            bottom: 50,
            width: WIDTH - 2 * EDGE,
            display: "flex",
            flexDirection: "column",
            fontSize: 54,
            lineHeight: 1.16,
            letterSpacing: "-0.02em",
          }}
        >
          {next.map((line) => (
            <span
              key={line}
              style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            >
              {line}
            </span>
          ))}
        </div>
      )}
    </Sheet>
  );
}

type PlanProps = {
  title: string;
  /** "1 hour, January 19 - 23" */
  about: string;
  /** The day of the month of each. */
  days: number[];
};

/** What to find a time for, in the navy of its page. Its days are as open as nobody has said when they are free. */
export function PlanPoster({ title, about, days }: PlanProps) {
  const [paper, ink, open] = ["#043673", "#ffffff", "#fdb515"];
  const gap = 12;
  const column = (WIDTH - 2 * EDGE - (days.length - 1) * gap) / days.length;
  return (
    <Sheet paper={paper} ink={ink}>
      <Title
        left={EDGE - 6}
        top={48}
        width={1100}
        size={sizeFor(title, [
          [10, 190],
          [30, 140],
          [60, 100],
          [300, 76],
        ])}
      >
        {title || "Find a time"}
      </Title>
      <div style={{ position: "absolute", left: EDGE, bottom: 206, fontSize: 48 }}>{about}</div>
      <div
        style={{ position: "absolute", left: EDGE, bottom: 0, display: "flex", height: 170, gap }}
      >
        {days.map((day, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              width: column,
              height: 170,
              background: open,
              color: paper,
              paddingLeft: Math.min(20, column * 0.12),
              paddingTop: 6,
              fontSize: Math.min(110, column * 0.62),
              lineHeight: 1.1,
              letterSpacing: "-0.04em",
            }}
          >
            {day}
          </div>
        ))}
      </div>
    </Sheet>
  );
}
