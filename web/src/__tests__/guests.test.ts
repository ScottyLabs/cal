import { expect, test } from "vitest";
import { fileName, toCsv } from "../app/components/event/guests";
import type { Session } from "../app/utils/session";

test("a name cannot run as a formula or break out of its cell", () => {
  const guests = [
    { name: '=HYPERLINK("https://x.test")', email: "eve@andrew.cmu.edu", waiting: false },
    { name: "O'Neil, Sam", email: "sam@andrew.cmu.edu", waiting: false },
  ];
  expect(toCsv(guests).split("\r\n")).toEqual([
    '"Name","Email"',
    `"'=HYPERLINK(""https://x.test"")","eve@andrew.cmu.edu"`,
    '"O\'Neil, Sam","sam@andrew.cmu.edu"',
  ]);
});

test("who is on the waitlist is in a column of its own, once there is one", () => {
  const eve = { name: "Eve", email: "eve@andrew.cmu.edu", waiting: false };
  const sam = { name: "Sam", email: "sam@andrew.cmu.edu", waiting: true };
  expect(toCsv([eve, sam]).split("\r\n")).toEqual([
    '"Name","Email","Status"',
    '"Eve","eve@andrew.cmu.edu","Signed up"',
    '"Sam","sam@andrew.cmu.edu","On the waitlist"',
  ]);
  expect(toCsv([])).toBe('"Name","Email"');
});

test("the file is named after the event and its day", () => {
  const session = { title: "Games: 1/2 night?", day: "2027-02-06" } as Session;
  expect(fileName(session)).toBe("Games 12 night 2027-02-06.csv");
});
