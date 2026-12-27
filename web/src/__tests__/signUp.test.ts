import { beforeEach, describe, expect, it, test, vi } from "vitest";
import { canGoEvery, deadlineOf, ordinal, spotsOf } from "../app/components/event/signUp";
import { linkOf, siteOf } from "../app/utils/links";
import type { Session } from "../app/utils/session";
import type { EventPage } from "../app/utils/types";

const date = (day: string) => ({ start: `2027-01-${day}T19:00:00-05:00` });
const page = (changes: object) =>
  ({
    spots: 40,
    taken: 40,
    waiting: 0,
    signup_closes: null,
    date: date("22"),
    next_dates: [date("15"), date("22")],
    you: { going: false, every: false, waiting: null },
    ...changes,
  }) as unknown as EventPage;
const session = (changes: Partial<Session>) => ({ going: false, ...changes }) as Session;

test("places in line", () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 102].map(ordinal)).toEqual([
    "1st",
    "2nd",
    "3rd",
    "4th",
    "11th",
    "12th",
    "13th",
    "21st",
    "102nd",
  ]);
});

describe("the spots", () => {
  it("count me once, whichever of the two answers knows it first", () => {
    const [mine, old] = [{ going: true, every: true, waiting: null }, page({ taken: 23 })];
    expect(spotsOf(old, session({}))).toMatchObject({ taken: 23, isFull: false });
    expect(spotsOf(old, session({ going: true }))!.taken).toBe(24);
    expect(spotsOf(page({ taken: 24, you: mine }), session({ going: true }))!.taken).toBe(24);
  });

  it("go to the next in line when I give mine back", () => {
    const you = { going: true, every: true, waiting: null };
    const after = spotsOf(page({ waiting: 6, you }), session({}));
    expect(after).toMatchObject({ taken: 40, waiting: 5, isFull: true });
  });

  it("are never more than there are, while the answer is on its way", () => {
    // The page says that I wait, and the calendar still that I go.
    const you = { going: false, every: true, waiting: 1 };
    const between = spotsOf(page({ waiting: 1, you }), session({ going: true }));
    expect(between).toMatchObject({ taken: 40, waiting: 1 });
  });

  it("are nothing without a number", () => {
    expect(spotsOf(page({ spots: null, taken: null }), session({}))).toBeUndefined();
  });
});

describe("the last day", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-15T10:00:00-05:00") });
  });
  const closes = "2027-01-21T17:00:00-05:00";

  it("is that of this date", () => {
    expect(deadlineOf(page({}))).toBeUndefined();
    expect(deadlineOf(page({ signup_closes: closes }))).toEqual({
      closes: new Date(closes),
      isPast: false,
    });
  });

  it("of the next date is as long before, and then nobody can start to go every week", () => {
    expect(canGoEvery(page({}))).toBe(false);
    expect(canGoEvery(page({ spots: null }))).toBe(true);
    expect(canGoEvery(page({ spots: null, signup_closes: closes }))).toBe(false);
    const next = { next_dates: [date("22")] };
    expect(canGoEvery(page({ spots: null, signup_closes: closes, ...next }))).toBe(true);
  });
});

describe("a link", () => {
  it.each([
    ["forms.gle/abc", "https://forms.gle/abc"],
    ["HTTP://forms.gle/abc", "http://forms.gle/abc"],
    [" https://docs.google.com/forms?a=b ", "https://docs.google.com/forms?a=b"],
    ["", undefined],
    ["two words.com", undefined],
    ["javascript:alert(1)", undefined],
    ["mailto:amy@andrew.cmu.edu", undefined],
    ["ftp://files.cmu.edu", undefined],
  ])("%j is read as %j", (text, link) => {
    expect(linkOf(text)).toBe(link);
  });

  it("is named by the site it really leads to", () => {
    expect(siteOf("https://www.forms.gle/abc")).toBe("forms.gle");
    expect(siteOf("https://cmu.edu@evil.test/")).toBe("evil.test");
    expect(siteOf("https://")).toBe("another site");
  });
});
