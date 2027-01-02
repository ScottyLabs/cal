import { expect, it } from "vitest";
import { ART } from "../app/components/event/posterArt";
import {
  anotherPoster,
  paperOf,
  posterNumber,
  posterStyle,
  sizeOf,
  subjectOf,
} from "../app/utils/poster";

const timed = {
  start: new Date("2027-02-06T13:00"),
  end: new Date("2027-02-06T15:00"),
  allDay: false,
};
const event = { ...timed, title: "Board Games" };

it.each([
  ["Women's Basketball vs. Chicago", "basketball"],
  ["Carnegie Mellon Opera: Hansel und Gretel", "music"],
  ["Ignite Bible Study", "book"],
  ["KGB General Body Meeting", "meeting"],
  ["CMU/Pitt AstroLunch: Aditya Vijaykumar", undefined],
  ["Men's Water Polo Weekly Practice", undefined],
])("knows what %s is only when that is certain", (title, subject) => {
  expect(subjectOf(title)).toBe(subject);
});

it.each([
  ["Board Games", 32],
  ["Lightsaber Training", 24],
])("shows every poster of %s once before the first comes back", (title, count) => {
  const event = { ...timed, title };
  const seen = new Set<number>();
  let poster = anotherPoster(event);
  while (!seen.has(poster)) {
    seen.add(poster);
    poster = anotherPoster({ ...event, poster });
  }
  expect(seen.size).toBe(count);
  expect(
    new Set([...seen].map((one) => JSON.stringify(posterStyle({ ...event, poster: one })))),
  ).toHaveProperty("size", count);
});

it("gives a title the poster that the API finds for it too", () => {
  expect(posterNumber({ title: "Game Night" })).toBe(17);
});

it.each([
  ["Saturday Board Games", "s"],
  ["Budgeting & Financial Literacy Workshop", "l"],
  [
    "The American Way of Welfare: What Should Government Do for Those Who Can't Provide for Themselves?",
    "xxl",
  ],
  // 6 and 27 letters without a space.
  ["\u6E2C\u8A66\u6E2C\u8A66\u6E2C\u8A66", "s"],
  ["\u6E2C\u8A66\u6D3B".repeat(9), "xl"],
])("sets %s in size %s", (title, size) => expect(sizeOf(title)).toBe(size));

/** Of the logo in the corner of a small poster, in the units of its drawing. See poster.css. */
const LOGO_TOP = 500 - (5 + 1 + 15) * 4;

it.each(["GBM", "Budgeting & Financial Literacy Workshop"])(
  "keeps the date of %s clear of the logo",
  (title) => {
    const drawn = ART.date({
      event: { ...event, title },
      height: 500,
      text: "",
      shape: "",
      paper: "",
    });
    expect((drawn.props as { y: number }).y).toBeLessThan(LOGO_TOP - 10);
  },
);

it("puts a picture on the color of its own edge", () => {
  expect(paperOf("190213/1b3a2f-Xy12Ab_4")).toBe("#1b3a2f");
  expect(paperOf("data:image/jpeg;paper=fff6e0;base64,AAAA")).toBe("#fff6e0");
  expect(paperOf("data:image/jpeg;base64,AAAA")).toBe("#16171a");
});
