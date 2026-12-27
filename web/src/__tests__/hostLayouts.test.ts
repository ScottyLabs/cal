import { beforeEach, expect, it, vi } from "vitest";
import ClubLayout, { generateMetadata as clubMetadata } from "../app/clubs/[id]/layout";
import CourseLayout, { generateMetadata as courseMetadata } from "../app/courses/[number]/layout";
import { clubOf, courseOf } from "./hosts";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));

const answer = vi.spyOn(globalThis, "fetch");
const json = (body: unknown, status = 200) =>
  answer.mockResolvedValue(new Response(JSON.stringify(body), { status }));
const club = (id = "4") => clubMetadata({ params: Promise.resolve({ id }) });
const course = (number = "15-122") => courseMetadata({ params: Promise.resolve({ number }) });

beforeEach(() => {
  vi.stubEnv("APP_URL", "https://cal.test");
  answer.mockReset();
});

it("names a club where its link is shared, with a short text and its poster", async () => {
  json(
    clubOf({ description: "We  fold\n\npaper. ".repeat(40), logo: "https://x.example/s2_a.png" }),
  );
  const { title, description, openGraph } = await club();
  expect(title).toBe("Origami Club");
  expect(description).toMatch(/^We fold paper\. We fold .*\.\.\.$/);
  expect(description!.length).toBeLessThan(205);
  expect(openGraph).toMatchObject({ title, description, images: [{ url: "/clubs/4/poster" }] });
});

it("names a course where its link is shared", async () => {
  json(courseOf());
  expect((await course()).title).toBe("15-122 Principles of Imperative Computation");
});

it("has a plain title when the API is down", async () => {
  answer.mockRejectedValue(new Error("offline"));
  expect(await club()).toEqual({ title: "Club" });
  expect(await course()).toEqual({ title: "15-122" });
});

it("is not found for a course or club that does not exist", async () => {
  json({}, 404);
  await expect(club()).rejects.toThrow("not found");
  await expect(course()).rejects.toThrow("not found");
});

it("is not found for what is no number, without asking the API", async () => {
  await expect(club("abc")).rejects.toThrow("not found");
  await expect(course("15-12")).rejects.toThrow("not found");
  const [clubPage, coursePage] = [
    (id: string) => ClubLayout({ children: "page", params: Promise.resolve({ id }) }),
    (number: string) => CourseLayout({ children: "page", params: Promise.resolve({ number }) }),
  ];
  await expect(clubPage("abc")).rejects.toThrow("not found");
  await expect(coursePage("abc")).rejects.toThrow("not found");
  expect(await clubPage("4")).toBe("page");
  expect(await coursePage("15122")).toBe("page");
  expect(answer).not.toHaveBeenCalled();
});
