// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { generateMetadata } from "../app/events/[id]/page";
import { GET } from "../app/events/[id]/poster/route";
import { GET as drawPlan } from "../app/events/find/[token]/poster/route";
import { canceledOf } from "./hosts";

// The server is not in Pittsburgh.
vi.hoisted(() => (process.env.TZ = "UTC"));

const page = {
  id: 5,
  title: "Board Games",
  all_day: false,
  timezone: "America/New_York",
  host: { id: 9, name: "Board Game Club", logo: null, kind: "club", course_number: null },
  date: { start: "2027-02-06T23:00:00Z", end: "2027-02-07T01:00:00Z", location: "CUC 100" },
};
const answer = vi.fn<typeof fetch>();
// What draws the image loads its own parts with fetch.
const realFetch = globalThis.fetch;
const isApi = (url: unknown) => /\/(events|plans)\//.test(String(url));

const metadata = (id: string, day?: string) =>
  generateMetadata({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ day }) });
const poster = (id: string) =>
  GET(new NextRequest(`https://cal.test/events/${id}/poster`), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  vi.stubEnv("APP_URL", "https://cal.test");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  answer.mockReset().mockImplementation(async () => Response.json(page));
  vi.stubGlobal("fetch", (...args: Parameters<typeof fetch>) =>
    isApi(args[0]) ? answer(...args) : realFetch(...args),
  );
});

it("a shared link says what, when in Pittsburgh, and where, with its poster", async () => {
  const { title, openGraph } = await metadata("5", "2027-02-06");
  expect(title).toBe("Board Games");
  expect(openGraph).toMatchObject({
    title: "Board Games",
    description: "Saturday, February 6, 6 - 8 PM, CUC 100, Board Game Club",
    url: "/events/5?day=2027-02-06",
    images: [{ url: "/events/5/poster?day=2027-02-06", width: 1200, height: 630 }],
  });
  expect(answer.mock.calls[0]![0]).toMatch(/\/events\/5\/page\?day=2027-02-06$/);
});

it("the key of an event that is not listed goes with every link", async () => {
  const { openGraph } = await metadata("5-1f0c", "2027-02-06");
  expect(openGraph).toMatchObject({
    url: "/events/5-1f0c?day=2027-02-06",
    images: [{ url: "/events/5-1f0c/poster?day=2027-02-06" }],
  });
  expect(answer.mock.calls[0]![0]).toMatch(/\/events\/5\/page\?day=2027-02-06&key=1f0c$/);
});

it("a page still opens when the API does not answer", async () => {
  answer.mockRejectedValue(new Error("down"));
  expect(await metadata("6")).toEqual({});
});

// Each title gives another kind of poster.
it.each(["Board Games", "Robotics", "ReadMe Pitch", "Taste of Pittsburgh: dumplings"])(
  "draws the poster of %s",
  async (title) => {
    answer.mockImplementation(async () => Response.json({ ...page, title }));
    const response = await poster("5");
    expect(response.headers.get("content-type")).toBe("image/png");
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(5000);
  },
  // The first one loads the font and what draws it.
  30_000,
);

it("an old link to a date that was canceled says so, also on its poster", async () => {
  answer.mockImplementation(async () => Response.json(canceledOf({ is_listed: false })));
  const { title, openGraph, robots } = await metadata("5-1f0c", "2027-02-06");
  expect(title).toBe("Canceled: Board Games");
  expect(openGraph).toMatchObject({
    description: "It was scheduled for Saturday, February 6.",
    images: [{ url: "/events/5-1f0c/poster?day=2027-02-06" }],
  });
  expect(robots).toEqual({ index: false });
  expect((await poster("5-1f0c")).status).toBe(200);
});

it("a link to find a time shows what it is for, and is not kept on the way", async () => {
  const plan = {
    title: "15-440 project",
    asks: "Jamie Park",
    minutes: 60,
    first_day: "2027-01-19",
    last_day: "2027-01-23",
  };
  answer.mockImplementation(async () => Response.json(plan));
  const response = await drawPlan(new Request("https://cal.test"), {
    params: Promise.resolve({ token: "abc" }),
  });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

it("a class or something that is not an event has no poster", async () => {
  answer.mockImplementation(async () => Response.json({ class_of: "15-122" }));
  expect((await poster("5")).status).toBe(404);
  expect((await poster("x")).status).toBe(404);
});
