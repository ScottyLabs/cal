"use client";

import { useCalendar } from "~/context/CalendarContext";
import { placeText } from "../../utils/places";
import Place from "../Place";
import { Fact } from "./Facts";
import { timesOf } from "./times";

/** Something from the person's Google Calendar, which is changed there. */
export default function OwnEvent() {
  const { selected } = useCalendar();
  if (selected?.kind !== "own") return null;
  const [day, hours] = timesOf(selected);
  return (
    <>
      <h2 className="break-words pr-8 text-[22px] font-bold leading-6 tracking-[-0.02em] [font-stretch:88%] [text-wrap:balance]">
        {selected.title}
      </h2>
      <p className="mt-1.5 font-medium text-muted">Your Google Calendar</p>
      <div className="mt-4 grid gap-[11px]">
        <Fact icon="clock">
          <b className="block font-semibold text-ink">{day}</b>
          {hours}
        </Fact>
        {placeText(selected.location) && (
          <Fact icon="pin">
            <b className="font-semibold text-ink">
              <Place location={selected.location} />
            </b>
          </Fact>
        )}
      </div>
    </>
  );
}
