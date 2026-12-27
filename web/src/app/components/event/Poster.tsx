import type { ReactNode } from "react";
import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import {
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
  className?: string;
};

/** The poster that the host uploaded, or one made from the day and time of the event. Its text is hidden from screen readers, so say it next to it. */
export default function Poster({
  event,
  mark,
  withTitle = true,
  tall = false,
  className = "",
}: Props) {
  const { kind, paper, text, shape } = posterStyle(event);
  const height = tall ? 620 : 500;
  const Art = ART[kind];
  const { title, start, end, allDay, picture } = event;
  if (picture) {
    const src = pictureUrl(picture);
    return (
      <span aria-hidden className={`poster ${tall ? "poster-tall" : ""} ${className}`}>
        {/* All of it shows, whatever its shape, and it fills what is left itself. */}
        <img src={src} alt="" className="poster-around" />
        <img src={src} alt="" className="poster-picture" />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={`poster ${tall ? "poster-tall" : ""} ${className}`}
      style={{ background: paper, color: text }}
    >
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="xMidYMid slice">
        <Art event={event} height={height} text={text} shape={shape} paper={paper} />
      </svg>
      {withTitle && (
        <span className={`poster-title poster-${sizeOf(title)}`}>{title || "Your event"}</span>
      )}
      <span className="poster-date">
        {formatDay(start)}
        {!allDay && <span className="block">{formatBlockHours(start, end)}</span>}
      </span>
      {mark && <span className="poster-mark">{mark}</span>}
    </span>
  );
}
