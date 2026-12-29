import type { ReactNode } from "react";
import { hostStyle } from "../../utils/orgColors";
import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import {
  paperOf,
  pictureUrl,
  POSTER_WIDTH as W,
  type PosterEvent,
  posterStyle,
  sizeOf,
} from "../../utils/poster";
import { ART } from "./posterArt";

type Props = {
  event: PosterEvent;
  /** In the corner: the logo of a club, the number of a course. */
  mark?: ReactNode;
  /** Off where the title is next to it. */
  withTitle?: boolean;
  /** Fills its box, for the page of an event. */
  tall?: boolean;
  /** It does not happen: its title is crossed out, and it fades. */
  isCanceled?: boolean;
  /** Over it in a band, on the same paper. */
  above?: ReactNode;
  className?: string;
};

/** The poster that the host uploaded, or one made from the day and time of the event. Its text is hidden from screen readers, so say it next to it. */
export default function Poster({
  event,
  mark,
  withTitle = true,
  tall = false,
  isCanceled = false,
  above,
  className = "",
}: Props) {
  const { kind, paper, text, shape } = posterStyle(event);
  const height = tall ? 620 : 500;
  const Art = ART[kind];
  const { title, start, end, allDay, picture } = event;
  // In a band it keeps its shape, on paper that goes on around it.
  const onPaper = (poster: ReactNode) =>
    tall ? (
      <span
        className={`poster-paper host-full block overflow-hidden wide:h-full ${isCanceled ? "opacity-40" : ""}`}
        style={{
          ...hostStyle(picture ? paperOf(picture) : paper),
          ...(!picture && { color: text }),
        }}
      >
        {above}
        {poster}
      </span>
    ) : (
      poster
    );
  if (picture) {
    return onPaper(
      <span
        aria-hidden
        className={`poster ${tall ? "poster-tall max-wide:!aspect-auto max-wide:!w-full" : isCanceled ? "opacity-40" : ""} ${className}`}
        style={{ background: paperOf(picture) }}
      >
        <img src={pictureUrl(picture)} alt="" className="poster-picture" />
      </span>,
    );
  }
  return onPaper(
    <span
      aria-hidden
      className={`poster ${tall ? "poster-tall" : isCanceled ? "opacity-40" : ""} ${className}`}
      style={{ background: paper, color: text }}
    >
      {/* All of it, whatever the shape of the page. */}
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="xMaxYMax meet">
        <Art event={event} height={height} text={text} shape={shape} paper={paper} />
      </svg>
      {withTitle && (
        <span
          dir="auto"
          className={`poster-title poster-${sizeOf(title)} ${isCanceled ? "line-through" : ""}`}
        >
          {title || "New event"}
        </span>
      )}
      <span className="poster-date">
        {formatDay(start)}
        {!allDay && <span className="block">{formatBlockHours(start, end)}</span>}
      </span>
      {mark && <span className="poster-mark">{mark}</span>}
    </span>,
  );
}
