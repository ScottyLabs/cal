"use client";

import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useGoogle } from "~/context/GoogleContext";
import { addDays, dayKey, startOfWeek } from "../../utils/days";
import { placeOf } from "../../utils/places";
import { overlapOf, startOf, titleOf } from "../../utils/session";
import Place from "../Place";
import PlaceMap, { isOnMap } from "../place/PlaceMap";
import Fact from "../ui/Fact";
import { textLink } from "../ui/links";
import { Skeleton } from "../ui/States";
import { timesOf } from "./times";

/** Something from the person's Google Calendar, which is changed there. */
export default function OwnEvent() {
  const { selected } = useCalendar();
  const week = selected && startOfWeek(startOf(selected));
  const { sessions } = useSessions(week ? dayKey(week) : "", week ? dayKey(addDays(week, 7)) : "");
  const { connection, isKnown } = useGoogle();
  if (selected?.kind !== "own") {
    const isLoading = connection === "loading" || (connection === "connected" && !isKnown);
    if (isLoading) return <Skeleton className="h-14 w-2/3" />;
    return <p className="pr-8 text-muted">Event not found</p>;
  }
  const [day, hours] = timesOf(selected);
  const place = placeOf(selected.location);
  // What Google shows as free takes no time.
  const overlap = selected.going ? overlapOf(selected, sessions) : undefined;
  return (
    <>
      <h2 className="title break-words pr-8">{selected.title}</h2>
      <p className="mt-1.5 font-medium text-muted">
        From your{" "}
        <a href={selected.link} target="_blank" rel="noopener noreferrer" className={textLink}>
          Google Calendar
        </a>
      </p>
      <div className="mt-4 grid gap-[11px]">
        <Fact icon="clock" title={day}>
          {hours}
        </Fact>
        {place.kind !== "unknown" && (
          <Fact icon="pin" title={<Place place={place} isDrawn={isOnMap(place)} />} />
        )}
        {overlap && (
          <Fact>
            <span className="text-now">Overlaps {titleOf(overlap)}</span>
          </Fact>
        )}
      </div>
      <PlaceMap session={selected} sessions={sessions} isPage={false} />
    </>
  );
}
