import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import { type PosterEvent, posterStyle, sizeOf } from "../../utils/poster";
import { ART } from "./posterArt";

const HEIGHT = 630;
const SIZES = { s: 132, l: 98, xl: 74, xxl: 60 };
const BESIDE_PICTURE = { s: 98, l: 78, xl: 64, xxl: 54 };

type Props = {
  event: PosterEvent;
  host: string;
  /** The one that the host uploaded, as a data URL. It is then where ours has its drawing. */
  picture?: string;
};

/** A poster on its side. next/og knows neither the widths of a font nor text in a drawing. */
export default function PosterImage({ event, host, picture }: Props) {
  const { kind, paper, text, shape } = posterStyle(event);
  const { title, start, end, allDay } = event;
  return (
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
            fontSize: 560,
            lineHeight: 1,
            letterSpacing: -30,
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
          width: picture ? 580 : 800,
          display: "block",
          lineClamp: 4,
          fontSize: (picture ? BESIDE_PICTURE : SIZES)[sizeOf(title)],
          lineHeight: 0.98,
          letterSpacing: "-0.028em",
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
}
