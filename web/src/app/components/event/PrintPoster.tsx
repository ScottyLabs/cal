"use client";

import { useEffect } from "react";
import { formatBlockHours, formatDay, formatMonthDay } from "../../utils/calendarUtils";
import { campusNow, onCampus } from "../../utils/clock";
import { DAYS } from "../../utils/days";
import { placeText } from "../../utils/places";
import { hostNames } from "../../utils/session";
import { paperOf, pictureUrl, POSTER_WIDTH, posterStyle, sizeOf } from "../../utils/poster";
import type { EventPage } from "../../utils/types";
import Button from "../ui/Button";
import QrCode from "../ui/QrCode";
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

export default function PrintPoster({ page, link }: Props) {
  const event = posterThere(page);
  const { host, cohost, date } = page;
  const location = placeText(date.location);
  // It hangs all semester, so it says every week and not only the next one.
  const isWeekly = page.repeats === "weekly" && page.next_dates.length > 1;
  const { kind: usual, paper, text, shape } = posterStyle(event);
  const kind = isWeekly && usual === "date" ? "clock" : usual;
  const { title, start, end, allDay, picture } = event;
  const Art = ART[kind];
  const now = campusNow();
  let needed = "";
  if (page.guest_list || page.signup_url) needed = "Sign up to attend";
  if (page.signup_closes && !isWeekly) {
    needed = `Sign up by ${formatMonthDay(onCampus(page.signup_closes))}`;
  }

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
            <h1 dir="auto" className={`poster-title poster-${sizeOf(title)}`}>
              {title}
            </h1>
          </>
        )}
        <div className={picture ? "print-facts is-apart" : "print-facts"}>
          <p>
            {picture && <b>{title}</b>}
            {isWeekly ? `${DAYS[start.getDay()]}s` : formatDay(start)}
            {!allDay && `, ${formatBlockHours(start, end)}`}
            {isWeekly && start > now && <span>From {formatMonthDay(start)}</span>}
            {location && <span>{location}</span>}
            <span>{hostNames({ host: host.name, cohost })}</span>
            {needed && <span>{needed}</span>}
          </p>
          <p className="print-code">
            <QrCode link={link} label="QR code of the event" />
            cmucal.com
          </p>
        </div>
      </article>
    </main>
  );
}
