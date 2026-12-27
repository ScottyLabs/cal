"use client";

import { useEffect } from "react";
import { encode } from "uqr";
import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import { placeText } from "../../utils/places";
import { hostNames } from "../../utils/session";
import { paperOf, pictureUrl, POSTER_WIDTH, posterStyle, sizeOf } from "../../utils/poster";
import type { EventPage } from "../../utils/types";
import Button from "../ui/Button";
import { ART } from "./posterArt";
import { posterThere } from "./posterThere";
import "~/styles/print.css";

/** A letter page is this high when it is as wide as our drawings. */
const HEIGHT = (POSTER_WIDTH * 11) / 8.5;

type Props = {
  page: EventPage;
  /** Where the code leads. */
  link: string;
};

/** Squares of a QR code, as one SVG path. */
function squares(link: string) {
  const { data, size } = encode(link, { border: 0, ecc: "M" });
  const path = data
    .flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  return { path, size };
}

export default function PrintPoster({ page, link }: Props) {
  const event = posterThere(page);
  const { host, cohost, date } = page;
  const location = placeText(date.location);
  const { kind, paper, text, shape } = posterStyle(event);
  const { title, start, end, allDay, picture } = event;
  const Art = ART[kind];
  const code = squares(link);

  // Once the font is there. The dialog can also be opened again by the button.
  useEffect(() => {
    void document.fonts.ready.then(() => window.print());
  }, []);

  return (
    <main className="print-page">
      <div className="print-actions">
        <Button variant="primary" onClick={() => window.print()}>
          Print
        </Button>
      </div>
      <article
        className="print-sheet"
        style={picture ? { background: paperOf(picture) } : { background: paper, color: text }}
      >
        {picture ? (
          <img src={pictureUrl(picture)} alt={title} className="print-picture" />
        ) : (
          <>
            <svg aria-hidden viewBox={`0 0 ${POSTER_WIDTH} ${HEIGHT}`} className="print-art">
              <Art event={event} height={HEIGHT * 0.94} text={text} shape={shape} paper={paper} />
            </svg>
            <h1 className={`poster-title poster-${sizeOf(title)}`}>{title}</h1>
          </>
        )}
        <div className={picture ? "print-facts is-apart" : "print-facts"}>
          <p>
            {picture && <b>{title}</b>}
            {formatDay(start)}
            {!allDay && `, ${formatBlockHours(start, end)}`}
            {location && <span>{location}</span>}
            <span>{hostNames({ host: host.name, cohost })}</span>
          </p>
          <p className="print-code">
            <svg
              role="img"
              aria-label="QR code of the event"
              viewBox={`0 0 ${code.size} ${code.size}`}
              shapeRendering="crispEdges"
            >
              <path d={code.path} fill="currentColor" />
            </svg>
            cmucal.com
          </p>
        </div>
      </article>
    </main>
  );
}
