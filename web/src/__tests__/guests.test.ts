import { expect, test } from "vitest";
import { fileName, toCsv } from "../app/components/event/guests";
import type { Session } from "../app/utils/session";

test("a name cannot run as a formula or break out of its cell", () => {
  const guests = [
    { name: '=HYPERLINK("https://x.test")', email: "eve@andrew.cmu.edu" },
    { name: "O'Neil, Sam", email: "sam@andrew.cmu.edu" },
  ];
  expect(toCsv(guests).split("\r\n")).toEqual([
    '"Name","Email"',
    `"'=HYPERLINK(""https://x.test"")","eve@andrew.cmu.edu"`,
    '"O\'Neil, Sam","sam@andrew.cmu.edu"',
  ]);
});

test("the file is named after the event and its day", () => {
  const session = { title: "Games: 1/2 night?", day: "2027-02-06" } as Session;
  expect(fileName(session)).toBe("Games 12 night 2027-02-06.csv");
});
