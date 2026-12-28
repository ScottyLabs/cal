import { expect, test } from "vitest";
import { countChoices, fileName, toCsv } from "../app/components/event/guests";
import type { Session } from "../app/utils/session";

test("a name cannot run as a formula or break out of its cell", () => {
  const guests = [
    {
      name: '=HYPERLINK("https://x.test")',
      email: "eve@andrew.cmu.edu",
      waiting: false,
      answers: [],
    },
    { name: "O'Neil, Sam", email: "sam@andrew.cmu.edu", waiting: false, answers: [] },
  ];
  expect(toCsv(guests, []).split("\r\n")).toEqual([
    '"Name","Email"',
    `"'=HYPERLINK(""https://x.test"")","eve@andrew.cmu.edu"`,
    '"O\'Neil, Sam","sam@andrew.cmu.edu"',
  ]);
});

test("who is on the waitlist is in a column of its own, once there is one", () => {
  const eve = { name: "Eve", email: "eve@andrew.cmu.edu", waiting: false, answers: [] };
  const sam = { name: "Sam", email: "sam@andrew.cmu.edu", waiting: true, answers: [] };
  expect(toCsv([eve, sam], []).split("\r\n")).toEqual([
    '"Name","Email","Status"',
    '"Eve","eve@andrew.cmu.edu","Signed up"',
    '"Sam","sam@andrew.cmu.edu","On the waitlist"',
  ]);
  expect(toCsv([], [])).toBe('"Name","Email"');
});

test("each question has a column, and its choices are counted", () => {
  const food = { id: "f", text: "Food?", choices: ["Vegan", "None"], required: false };
  const note = { id: "n", text: "Note?", choices: null, required: false };
  const guests = ["None", "Meat", "None", null].map((answer, i) => ({
    name: `${i}`,
    email: "",
    waiting: false,
    answers: [answer, i === 0 ? "=1+1" : null],
  }));
  expect(toCsv(guests, [food, note]).split("\r\n").slice(0, 3)).toEqual([
    '"Name","Email","Food?","Note?"',
    `"0","","None","'=1+1"`,
    '"1","","Meat",""',
  ]);
  // "Meat" was a choice before.
  const answers = guests.map((guest) => guest.answers[0]!);
  expect(countChoices(food, answers)).toBe("None 2, Meat 1");
});

test("the file is named after the event and its day", () => {
  const session = { title: "Games: 1/2 night?", day: "2027-02-06" } as Session;
  expect(fileName(session)).toBe("Games 12 night 2027-02-06.csv");
});
