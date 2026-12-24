import { it, expect } from "vitest";
import { feedUrl } from "../app/utils/calendarLink";

const FEED =
  "https://calendar.google.com/calendar/ical/abc%40group.calendar.google.com/public/basic.ics";

it.each([
  [
    "the shareable link",
    `https://calendar.google.com/calendar/u/0?cid=${btoa("abc@group.calendar.google.com").replace(/=+$/, "")}`,
  ],
  [
    "the public URL",
    "https://calendar.google.com/calendar/embed?src=abc%40group.calendar.google.com&ctz=America%2FNew_York",
  ],
  ["the iCal address", `  ${FEED} `],
])("finds the feed behind %s", (_, link) => {
  expect(feedUrl(link)).toBe(FEED);
});

it.each(["https://example.com/a.ics", "webcal://example.com/a.ics", "scottylabs"])(
  "leaves %s alone",
  (link) => expect(feedUrl(link)).toBe(link),
);
