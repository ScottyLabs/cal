"use client";

import { useCalendar, useSessions } from "~/context/CalendarContext";
import { addDays, dayKey, startOfWeek } from "../../utils/days";
import { placeOf } from "../../utils/places";
import { startOf } from "../../utils/session";
import Place from "../Place";
import PlaceMap, { isOnMap } from "../place/PlaceMap";
import { Fact } from "./Facts";
import { timesOf } from "./times";

/** Something from the person's Google Calendar, which is changed there. */
export default function OwnEvent() {
  const { selected } = useCalendar();
  const week = selected && startOfWeek(startOf(selected));
  const { sessions } = useSessions(week ? dayKey(week) : "", week ? dayKey(addDays(week, 7)) : "");
  if (selected?.kind !== "own") return null;
  const [day, hours] = timesOf(selected);
  const place = placeOf(selected.location);
  return (
    <>
      <h2 className="title break-words pr-8">{selected.title}</h2>
      <p className="mt-1.5 font-medium text-muted">From your Google Calendar</p>
      <div className="mt-4 grid gap-[11px]">
        <Fact icon="clock">
          <b className="block font-semibold text-ink">{day}</b>
          {hours}
        </Fact>
        {place.kind !== "unknown" && (
          <Fact icon="pin">
            <b className="font-semibold text-ink">
              <Place place={place} isDrawn={isOnMap(place)} />
            </b>
          </Fact>
        )}
      </div>
      <PlaceMap session={selected} sessions={sessions} isPage={false} />
    </>
  );
}
