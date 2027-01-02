import type { ReactNode } from "react";
import { POSTER_WIDTH as W, sizeOf, type Subject } from "../../utils/poster";

/** The inks: of the text, of the one shape, and the paper itself, for what is cut out. */
type Inks = { text: string; shape: string; paper: string };

/** They all stand on this line of a sheet of 400 by 500, and end about 245 above it. */
const FOOT = 395;
const TALLEST = 245;

const times = (count: number, draw: (i: number) => ReactNode) =>
  Array.from({ length: count }, (_, i) => draw(i));

const line = (stroke: string, strokeWidth: number) => ({ fill: "none", stroke, strokeWidth });

const PIPS = [
  [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
] as const;

type DieProps = {
  x: number;
  y: number;
  size: number;
  turn: number;
  pips: 0 | 1;
  fill: string;
  paper: string;
};

/** Functions and no components, because the pictures of links only draw plain shapes. */
const die = ({ x, y, size, turn, pips, fill, paper }: DieProps) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <rect x={-size / 2} y={-size / 2} width={size} height={size} rx={size * 0.14} fill={fill} />
    {PIPS[pips].map(([i, j]) => (
      <circle
        key={`${i} ${j}`}
        cx={i * size * 0.27}
        cy={j * size * 0.27}
        r={size * 0.092}
        fill={paper}
      />
    ))}
  </g>
);

const person = ({ x, y, size, fill }: { x: number; y: number; size: number; fill: string }) => (
  <>
    <circle cx={x} cy={y} r={34 * size} fill={fill} />
    <path
      d={`M${x - 58 * size} ${FOOT}V${y + 100 * size}Q${x - 58 * size} ${y + 46 * size} ${x} ${y + 46 * size}T${x + 58 * size} ${y + 100 * size}V${FOOT}Z`}
      fill={fill}
    />
  </>
);

/** What an event is about, in a few forms each, so that two of them on one wall differ. */
const DRAWINGS: Record<Subject, ((inks: Inks) => ReactNode)[]> = {
  basketball: [
    ({ shape, paper }) => (
      <g transform="rotate(-24 300 268)">
        <circle cx={300} cy={268} r={127} fill={shape} />
        <path
          d="M173 268H427M300 141V395M206 182Q277 268 206 354M394 182Q323 268 394 354"
          {...line(paper, 7)}
        />
      </g>
    ),
    ({ text, shape }) => (
      <>
        <rect x={150} y={150} width={300} height={118} {...line(text, 7)} />
        <rect x={196} y={254} width={176} height={14} fill={shape} />
        {times(7, (i) => (
          <path key={i} d={`M${200 + i * 28} 268L${222 + i * 20.5} 392`} {...line(text, 3.5)} />
        ))}
        {times(4, (i) => (
          <path key={i} d={`M${206 + i * 6} ${292 + i * 28}H${362 - i * 6}`} {...line(text, 3.5)} />
        ))}
      </>
    ),
    ({ text, shape, paper }) => (
      <>
        <path
          d="M20 392Q150 90 300 210"
          strokeDasharray="3 15"
          strokeLinecap="round"
          {...line(text, 5)}
        />
        <g transform="rotate(30 318 228)">
          <circle cx={318} cy={228} r={74} fill={shape} />
          <path d="M244 228H392M318 154V302" {...line(paper, 5)} />
        </g>
        <rect x={-10} y={389} width={430} height={6} fill={text} />
      </>
    ),
  ],
  music: [
    ({ text, shape }) => (
      <>
        {times(5, (i) => (
          <rect
            key={i}
            x={-10}
            y={268 + i * 25}
            width={430}
            height={2.5}
            fill={text}
            opacity={0.6}
          />
        ))}
        {[
          [168, 358],
          [344, 330],
        ].map(([x, y]) => (
          <ellipse
            key={x}
            cx={x}
            cy={y}
            rx={43}
            ry={31}
            transform={`rotate(-20 ${x} ${y})`}
            fill={shape}
          />
        ))}
        <path d="M198 355V210L385 175V328H374V218L209 250V355Z" fill={shape} />
      </>
    ),
    ({ text, shape }) => (
      <>
        {times(6, (i) => (
          <rect key={i} x={40 + i * 64} y={175} width={58} height={220} fill={text} />
        ))}
        {[0, 1, 3, 4].map((i) => (
          <rect key={i} x={80 + i * 64} y={175} width={40} height={132} fill={shape} />
        ))}
      </>
    ),
    ({ text, shape }) => (
      <>
        <path
          d="M-10 160H410V395H372Q360 270 226 214Q214 208 200 208Q186 208 174 214Q40 270 28 395H-10Z"
          fill={shape}
        />
        {times(4, (i) => (
          <path
            key={i}
            d={`M${22 + i * 40} 165Q${20 + i * 30} 260 ${4 + i * 9} 395M${378 - i * 40} 165Q${380 - i * 30} 260 ${396 - i * 9} 395`}
            {...line(text, 2.5)}
          />
        ))}
        <rect x={-10} y={389} width={430} height={6} fill={text} />
      </>
    ),
  ],
  games: [
    ({ text, shape, paper }) => (
      <>
        {die({ x: 140, y: 325, size: 112, turn: -14, pips: 0, fill: text, paper: paper })}
        {die({ x: 312, y: 270, size: 178, turn: 12, pips: 1, fill: shape, paper: paper })}
      </>
    ),
    ({ text, shape, paper }) => (
      <>
        <g transform="rotate(-14 200 300)">
          <rect x={120} y={180} width={138} height={200} rx={12} fill={text} />
        </g>
        <g transform="rotate(10 300 290)">
          <rect x={222} y={172} width={150} height={214} rx={12} fill={shape} />
          <path d="M297 222L336 279L297 336L258 279Z" fill={paper} />
        </g>
      </>
    ),
  ],
  chess: [
    ({ text, shape }) => (
      <>
        <circle cx={284} cy={208} r={50} fill={shape} />
        <path
          d="M250 250H318L336 268H318Q322 330 362 372V395H206V372Q246 330 250 268H232Z"
          fill={shape}
        />
        {times(5, (i) => (
          <rect key={i} x={-10 + i * 84} y={383} width={42} height={12} fill={text} />
        ))}
      </>
    ),
  ],
  film: [
    ({ text, shape, paper }) => (
      <>
        <rect x={130} y={246} width={264} height={149} fill={shape} />
        <g transform="rotate(-14 130 246)">
          <rect x={130} y={204} width={264} height={36} fill={text} />
          {times(4, (i) => (
            <path key={i} d={`M${150 + i * 68} 204h30l-20 36h-30Z`} fill={paper} />
          ))}
        </g>
      </>
    ),
    ({ text, shape, paper }) => (
      <g transform="rotate(-10 230 285)">
        <rect x={-60} y={192} width={560} height={170} fill={text} />
        {times(16, (i) => (
          <path
            key={i}
            d={`M${-52 + i * 36} 200h20v16h-20ZM${-52 + i * 36} 338h20v16h-20Z`}
            fill={paper}
          />
        ))}
        {times(4, (i) => (
          <rect key={i} x={-40 + i * 138} y={226} width={122} height={102} fill={shape} />
        ))}
      </g>
    ),
  ],
  food: [
    ({ text, shape, paper }) => (
      <>
        <circle cx={296} cy={270} r={125} fill={shape} />
        <circle cx={296} cy={270} r={88} {...line(paper, 5)} />
        <path
          transform="translate(52 172)"
          d="M0 0h11v72h11v-72h11v72h11v-72h11v88q0 20 -17 25v107h-21v-107q-17 -5 -17 -25Z"
          fill={text}
        />
      </>
    ),
    ({ text, shape }) => (
      <>
        <path d="M110 280H390Q386 395 250 395Q114 395 110 280Z" fill={shape} />
        {times(3, (i) => (
          <path
            key={i}
            d={`M${196 + i * 54} 258q-20 -24 0 -46t0 -46`}
            strokeLinecap="round"
            {...line(text, 8)}
          />
        ))}
      </>
    ),
  ],
  book: [
    ({ shape, paper }) => (
      <>
        <path
          d="M240 215C180 165 100 169 40 189V361C100 341 180 337 240 387C300 337 380 341 440 361V189C380 169 300 165 240 215Z"
          fill={shape}
        />
        <path d="M240 215V387" {...line(paper, 6)} />
        {times(3, (i) => (
          <path
            key={i}
            d={`M74 ${227 + i * 36}Q148 ${211 + i * 36} 210 ${245 + i * 36}M406 ${227 + i * 36}Q332 ${211 + i * 36} 270 ${245 + i * 36}`}
            {...line(paper, 5)}
          />
        ))}
      </>
    ),
  ],
  writing: [
    ({ text, shape, paper }) => (
      <>
        <g transform="translate(108 370) rotate(-36)">
          <path d="M0 0L62 -31V31Z" fill={text} />
          <rect x={62} y={-31} width={420} height={62} fill={shape} />
          <path d="M62 -9H482M62 11H482" {...line(paper, 4)} opacity={0.55} />
        </g>
        <path d="M22 378C66 355 78 392 108 370" {...line(text, 5)} />
      </>
    ),
  ],
  career: [
    ({ text, shape }) => (
      <>
        <path d="M200 160H320L290 208H230Z" fill={text} />
        <path d="M230 208H290L322 350L260 395L198 350Z" fill={shape} />
        <path d="M214 280L306 250L310 270L209 303Z" fill={text} />
      </>
    ),
    ({ text, shape }) => (
      <>
        {times(4, (i) => (
          <g key={i}>
            <rect x={80 + i * 86} y={350 - i * 46} width={400} height={45 + i * 46} fill={shape} />
            <rect x={80 + i * 86} y={350 - i * 46} width={86} height={7} fill={text} />
          </g>
        ))}
        <circle cx={123} cy={316} r={30} fill={text} />
      </>
    ),
  ],
  meeting: [
    ({ text, shape }) => (
      <>
        <circle cx={266} cy={277} r={52} {...line(text, 3)} />
        {times(9, (i) => {
          const angle = (i / 9) * 2 * Math.PI - 1.2;
          return (
            <circle
              key={i}
              cx={(266 + 100 * Math.cos(angle)).toFixed(1)}
              cy={(277 + 100 * Math.sin(angle)).toFixed(1)}
              r={27}
              fill={i === 0 ? text : shape}
            />
          );
        })}
      </>
    ),
    ({ text, shape }) => (
      <>
        <rect x={120} y={252} width={300} height={60} rx={8} fill={shape} />
        {times(4, (i) => (
          <g key={i} fill={text}>
            <circle cx={158 + i * 74} cy={218} r={23} />
            <circle cx={158 + i * 74} cy={346} r={23} />
          </g>
        ))}
        <circle cx={88} cy={282} r={23} fill={shape} />
      </>
    ),
    ({ text, shape }) => (
      <>
        {person({ x: 150, y: 250, size: 1, fill: text })}
        {person({ x: 330, y: 250, size: 1, fill: text })}
        {person({ x: 240, y: 212, size: 1.2, fill: shape })}
      </>
    ),
  ],
};

/** How high a drawing may be, as a share, under a title of that size. */
const ROOM = { s: 1.06, l: 0.92, xl: 0.86, xxl: 0.74 } as const;

type Props = Inks & { subject: Subject; look: number; title: string; height: number };

export function subjectArt({ subject, look, title, height, ...inks }: Props) {
  const looks = DRAWINGS[subject];
  const foot = height * 0.79;
  // A taller poster has more room between its title and its date.
  const scale = ROOM[sizeOf(title)] * Math.min(1.24, 1 + (height - 500) / TALLEST / 2);
  return (
    <g transform={`translate(${W} ${foot}) scale(${scale.toFixed(3)}) translate(${-W} ${-FOOT})`}>
      {looks[look % looks.length]!(inks)}
    </g>
  );
}
