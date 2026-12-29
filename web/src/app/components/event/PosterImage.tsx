import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import { paperOf, type PosterEvent, posterStyle, sizeOf } from "../../utils/poster";
import { ART } from "./posterArt";

const HEIGHT = 630;
const SIZES = { s: 132, l: 98, xl: 74, xxl: 60 };
const BESIDE_PICTURE = { s: 98, l: 78, xl: 64, xxl: 54 };
/** The digits of a date, which is beside the title too. */
const [DIGITS, SMALL_DIGITS] = [470, 420];

type Props = {
  event: PosterEvent;
  host: string;
  /** The one that the host uploaded, as a data URL. It is then where ours has its drawing. */
  picture?: string;
  /** It does not happen: its title is crossed out, and it fades. */
  isCanceled?: boolean;
};

/** A poster on its side. next/og knows neither the widths of a font nor text in a drawing. */
export default function PosterImage({ event, host, picture, isCanceled = false }: Props) {
  const { kind, paper, text, shape } = posterStyle(event);
  const { title, start, end, allDay } = event;
  const size = sizeOf(title);
  const poster = (
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        background: paper,
        color: text,
        fontFamily: "Archivo",
        fontWeight: 800,
      }}
    >
      {picture ? (
        <img
          src={picture}
          alt=""
          height={HEIGHT}
          width={HEIGHT * 0.8}
          style={{ position: "absolute", right: 0, top: 0, objectFit: "contain" }}
        />
      ) : kind === "date" ? (
        <div
          style={{
            position: "absolute",
            right: -20,
            bottom: -30,
            fontSize: size === "s" ? DIGITS : SMALL_DIGITS,
            lineHeight: 1,
            letterSpacing: "-0.054em",
            color: shape,
          }}
        >
          {String(start.getDate())}
        </div>
      ) : (
        <svg
          viewBox="0 0 400 500"
          width={HEIGHT * 0.8}
          height={HEIGHT}
          style={{ position: "absolute", right: 0, top: 0 }}
        >
          {ART[kind]({ event, height: 500, text, shape, paper })}
        </svg>
      )}
      <div
        style={{
          position: "absolute",
          left: 60,
          top: 46,
          width: picture ? 580 : 740,
          display: "block",
          lineClamp: 4,
          fontSize: (picture ? BESIDE_PICTURE : SIZES)[size],
          lineHeight: 0.98,
          letterSpacing: "-0.028em",
          textDecoration: isCanceled ? "line-through" : "none",
        }}
      >
        {title}
      </div>
      <div
        style={{
          position: "absolute",
          left: 60,
          bottom: 50,
          display: "flex",
          flexDirection: "column",
          fontSize: 44,
          lineHeight: 1.16,
        }}
      >
        <span>{formatDay(start)}</span>
        {!allDay && <span>{formatBlockHours(start, end)}</span>}
        <span
          style={{
            maxWidth: 580,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {host}
        </span>
      </div>
    </div>
  );
  if (!isCanceled) return poster;
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#ffffff" }}>
      <div style={{ display: "flex", width: "100%", height: "100%", opacity: 0.4 }}>{poster}</div>
      <div
        style={{
          position: "absolute",
          left: 60,
          bottom: 210,
          color: "#ba102c",
          fontFamily: "Archivo",
          fontSize: 76,
          letterSpacing: "-0.028em",
        }}
      >
        Canceled
      </div>
    </div>
  );
}

/** The poster upright, as the app draws it, in twice its size there. For emails. */
export const UPRIGHT = { width: 800, height: 1000 };
const UPRIGHT_SIZES = { s: 124, l: 92, xl: 70, xxl: 56 };

export function UprightPoster({ event, picture }: Omit<Props, "host">) {
  const { kind, paper, text, shape } = posterStyle(event);
  const { title, start, end, allDay } = event;
  const { width, height } = UPRIGHT;
  if (picture) {
    return (
      <div style={{ display: "flex", width, height, background: paperOf(event.picture!) }}>
        <img src={picture} alt="" width={width} height={height} style={{ objectFit: "contain" }} />
      </div>
    );
  }
  return (
    <div
      style={{
        display: "flex",
        width,
        height,
        background: paper,
        color: text,
        fontFamily: "Archivo",
        fontWeight: 800,
      }}
    >
      {kind === "date" ? (
        <div
          style={{
            position: "absolute",
            right: -24,
            bottom: 90,
            fontSize: 640,
            lineHeight: 1,
            letterSpacing: -36,
            color: shape,
          }}
        >
          {String(start.getDate())}
        </div>
      ) : (
        <svg
          viewBox="0 0 400 500"
          width={width}
          height={height}
          style={{ position: "absolute", left: 0, top: 0 }}
        >
          {ART[kind]({ event, height: 500, text, shape, paper })}
        </svg>
      )}
      <div
        style={{
          position: "absolute",
          left: 52,
          top: 40,
          width: 700,
          display: "block",
          lineClamp: 4,
          fontSize: UPRIGHT_SIZES[sizeOf(title)],
          lineHeight: 0.98,
          letterSpacing: "-0.028em",
        }}
      >
        {title}
      </div>
      <div
        style={{
          position: "absolute",
          left: 52,
          bottom: 48,
          display: "flex",
          flexDirection: "column",
          fontSize: 48,
          lineHeight: 1.16,
        }}
      >
        <span>{formatDay(start)}</span>
        {!allDay && <span>{formatBlockHours(start, end)}</span>}
      </div>
    </div>
  );
}
