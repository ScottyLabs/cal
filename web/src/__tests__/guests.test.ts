import { expect, test } from "vitest";
import { countAnswers, fileName, toCsv, toLines } from "../app/components/event/guests";
import type { Session } from "../app/utils/session";
import type { Guest } from "../app/utils/types";

const eve: Guest = {
  id: 1,
  name: "Eve",
  email: "eve@andrew.cmu.edu",
  waiting: false,
  answers: [],
  here: null,
};

test("a name cannot run as a formula or break out of its cell", () => {
  const guests = [
    { ...eve, name: '=HYPERLINK("https://x.test")' },
    { ...eve, name: "O'Neil, Sam", email: "sam@andrew.cmu.edu" },
  ];
  expect(toCsv(guests, []).split("\r\n")).toEqual([
    '"Name","Email"',
    `"'=HYPERLINK(""https://x.test"")","eve@andrew.cmu.edu"`,
    '"O\'Neil, Sam","sam@andrew.cmu.edu"',
  ]);
  expect(toLines(guests, [])).toBe(
    `Name\tEmail\n'=HYPERLINK("https://x.test")\teve@andrew.cmu.edu\nO'Neil, Sam\tsam@andrew.cmu.edu`,
  );
});

test("who waits and who came are in columns of their own, once there is someone", () => {
  const sam = { ...eve, name: "Sam", email: "sam@andrew.cmu.edu", waiting: true };
  expect(toCsv([eve, sam], []).split("\r\n")).toEqual([
    '"Name","Email","Status"',
    '"Eve","eve@andrew.cmu.edu","Signed up"',
    '"Sam","sam@andrew.cmu.edu","On the waitlist"',
  ]);
  expect(toCsv([{ ...eve, here: "2027-02-06T23:12:00Z" }, sam], []).split("\r\n")).toEqual([
    '"Name","Email","Status","Checked in"',
    '"Eve","eve@andrew.cmu.edu","Signed up","6:12 PM"',
    '"Sam","sam@andrew.cmu.edu","On the waitlist",""',
  ]);
  expect(toCsv([], [])).toBe('"Name","Email"');
});

test("each question has a column, and its choices are counted", () => {
  const food = {
    id: "f",
    text: "Food?",
    choices: ["Vegan", "None"],
    several: true,
    required: false,
  };
  const note = { id: "n", text: "Note?", choices: null, required: false };
  const guests = ["None", ["Meat", "None"], "None", null].map((answer, i) => ({
    ...eve,
    name: `${i}`,
    email: "",
    here: i === 0 ? "2027-02-06T23:12:00Z" : null,
    answers: [answer, i === 0 ? "=1+1" : null],
  }));
  expect(toCsv(guests, [food, note]).split("\r\n").slice(0, 3)).toEqual([
    '"Name","Email","Food?","Note?","Checked in"',
    `"0","","None","'=1+1","6:12 PM"`,
    '"1","","Meat, None","",""',
  ]);
  // "Meat" was a choice before.
  const answers = guests.map((guest) => guest.answers[0]!);
  expect(countAnswers(food, answers)).toBe("None 3, Meat 1");
  expect(countAnswers(note, ["Hi", null])).toBe("1 answer");
});

test("the file is named after the event and its day", () => {
  const session = { title: "Games: 1/2 night?", day: "2027-02-06" } as Session;
  expect(fileName(session)).toBe("Games 12 night 2027-02-06.csv");
});
