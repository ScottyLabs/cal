import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ClubsPage from "../app/clubs/page";
import { findClubs, type Kind, similarTo, suggestClubs, toSearchable } from "../app/clubs/search";
import { memory } from "../app/hooks/useRemembered";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { ClubListing } from "../app/utils/types";
import Providers from "../app/components/frame/Providers";

// The formats of calendarUtils keep the timezone they were made in.
vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));

vi.mock("../app/utils/api/schedules", () => ({ getSchedule: vi.fn() }));

let id = 0;
const club = (name: string, more: Partial<ClubListing> = {}): ClubListing => ({
  id: ++id,
  name,
  logo: null,
  tags: [],
  about: null,
  managed: false,
  next: null,
  ...more,
});
const games = club("Board Game Club", {
  tags: ["Gaming"],
  about: "We play games.",
  next: {
    title: "Board Games",
    start_datetime: "2026-12-26T18:00:00Z",
    is_all_day: false,
    event_timezone: "America/New_York",
    location: "CUC",
    repeats: "weekly",
  },
});
const polo = club("Men's Water Polo", { tags: ["Club Sports/Recreation"] });
const agape = club("Agap\u00E9 Ministry", { tags: ["Religious/Spiritual"] });
const anime = club("Vermillion Anime Club", { about: "We watch films and play video games." });
const clubs = [games, polo, agape, anime];

const names = (term: string, kind: Kind = "", from = clubs) =>
  findClubs(from.map(toSearchable), term, kind).map(({ name }) => name);

describe("similarTo", () => {
  const dance = (name: string) => club(name, { tags: ["Dance", "Social"] });
  const many = Array.from({ length: 20 }, (_, i) => club(`Social ${i}`, { tags: ["Social"] }));

  it("names at most three that share what is rare, and not itself", () => {
    const troupes = ["Bhangra", "Soulstylz", "Dancers", "Raasta", "Tanz"].map(dance);
    const found = similarTo(troupes[0]!.id, [...many, ...troupes]);
    expect(found).toHaveLength(3);
    expect(found.every((one) => one.tags.includes("Dance") && one !== troupes[0])).toBe(true);
  });

  it("names none when all they share is what every club says", () => {
    const only = dance("Bhangra");
    expect(similarTo(only.id, [only, ...many])).toEqual([]);
  });
});

describe("findClubs", () => {
  it("puts a match in the name before one in the tags, and those before the description", () => {
    const list = [
      club("The Tartan", { about: "We write about music." }),
      club("Tartan Tap", { tags: ["Music-focused"] }),
      club("Computer Music Club"),
    ];
    expect(names("music", "", list)).toEqual(["Computer Music Club", "Tartan Tap", "The Tartan"]);
  });

  it.each([
    ["mens", "Men's Water Polo"],
    ["agape", "Agap\u00E9 Ministry"],
    ["boardgame", "Board Game Club"],
  ])("finds %s", (term, name) => {
    expect(names(term)[0]).toBe(name);
  });

  it("needs every word, and does not match across words or inside a description", () => {
    expect(names("anime polo")).toEqual([]);
    expect(names("deo")).toEqual([]);
    expect(names("dg")).toEqual([]);
  });

  it("narrows by kind", () => {
    expect(names("", "Sports")).toEqual(["Men's Water Polo"]);
    expect(names("board", "Sports")).toEqual([]);
  });
});

describe("ClubsPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-23T17:00:00Z"), toFake: ["Date"] });
    memory.clear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(getSchedule).mockResolvedValue({
      schedule_id: 1,
      courses: [],
      clubs: [
        { org_id: agape.id, name: agape.name, logo: null },
        { org_id: 900, name: "University Events", logo: null },
      ],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const open = (answer: Promise<{ data: unknown }> = Promise.resolve({ data: clubs })) => {
    vi.spyOn(api, "get").mockImplementation((path) =>
      path.endsWith("/clubs") ? answer : Promise.resolve({ data: [] }),
    );
    return render(
      <Providers>
        <ClubsPage />
      </Providers>,
    );
  };
  const section = async (name: string) => {
    await screen.findAllByRole("link");
    return within((await screen.findByRole("heading", { level: 2, name })).closest("section")!);
  };
  const rows = (list: Awaited<ReturnType<typeof section>>) =>
    list.getAllByRole("link").map((link) => link.textContent);
  const search = (term: string) =>
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: term } });

  it("has the clubs that meet this week, then the others with those of the person first", async () => {
    open();
    expect(rows(await section("Meeting this week"))).toEqual([
      "Board Game ClubSaturday, 1 PMWe play games.",
    ]);
    expect(rows(await section("More clubs"))).toEqual([
      // A campus group is not in the list of clubs, but can be followed.
      "University Events",
      "Agap\u00E9 Ministry",
      "Men's Water Polo",
      "Vermillion Anime ClubWe watch films and play video games.",
    ]);
  });

  it.each([
    ["2026-12-23T23:00:00Z", false, "Today, 6 PM"],
    ["2026-12-23T16:30:00Z", false, "Now"],
    ["2026-12-20T05:00:00Z", true, "Now"],
    ["2026-12-23T05:00:00Z", true, "Today"],
    ["2027-01-15T23:00:00Z", false, "Fri, Jan 15, 6 PM"],
  ])("says when a club is next: %s", async (start_datetime, is_all_day, text) => {
    const next = { ...games.next!, start_datetime, is_all_day };
    open(Promise.resolve({ data: [{ ...games, about: null, next }] }));
    expect(await screen.findByRole("link", { name: /Board Game/ })).toHaveTextContent(
      `Board Game Club${text}`,
    );
  });

  it("keeps a club in its place when it is followed", async () => {
    vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    open();
    const list = await section("More clubs");
    const before = rows(list);
    fireEvent.click(list.getByRole("button", { name: "Follow Men's Water Polo" }));
    vi.mocked(getSchedule).mockResolvedValue({
      schedule_id: 1,
      courses: [],
      clubs: [{ org_id: polo.id, name: polo.name, logo: null }],
    });
    expect(
      await list.findByRole("button", { name: "Following Men's Water Polo" }),
    ).toBeInTheDocument();
    expect(rows(list)).toEqual(before);
  });

  it("puts the best match of a search first, and remembers the search", async () => {
    const { unmount } = open();
    await section("More clubs");
    search("ministry");
    await waitFor(() => expect(screen.queryByText("Men's Water Polo")).not.toBeInTheDocument());
    expect(rows(await section("Clubs"))).toEqual(["Agap\u00E9 Ministry"]);

    unmount();
    open();
    expect(rows(await section("Clubs"))).toEqual(["Agap\u00E9 Ministry"]);
    expect(screen.getByRole("searchbox")).toHaveValue("ministry");
  });

  it("narrows by kind, and offers to add a club that is not there", async () => {
    open();
    await section("More clubs");
    fireEvent.click(screen.getByRole("button", { name: "Sports" }));
    await waitFor(() =>
      expect(screen.queryByText("Vermillion Anime Club")).not.toBeInTheDocument(),
    );
    expect(rows(await section("Clubs"))).toEqual(["Men's Water Polo"]);
    expect(screen.getByRole("button", { name: "Sports" })).toHaveAttribute("aria-pressed", "true");

    search("chess");
    expect(await screen.findByText('No clubs match "chess"')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a club" })).toBeInTheDocument();
  });
});

it("suggests other clubs to everyone, with something coming and of every kind", () => {
  const next = games.next;
  const sports = Array.from({ length: 12 }, (_, i) =>
    club(`Team ${i}`, { tags: ["Club Sports/Recreation"], next }),
  );
  const dance = Array.from({ length: 3 }, (_, i) =>
    club(`Dance ${i}`, { tags: ["Dance-focused"], next }),
  );
  const quiet = club("Quiet Club", { tags: ["Music-focused"] });
  const all = [quiet, ...sports, ...dance];
  const names = (person: string, from = all) =>
    suggestClubs(from, person, 6).map((one) => one.name);

  expect(names("a")).toEqual(names("a", [...all].reverse()));
  expect(names("a")).not.toEqual(names("b"));
  expect(names("a").filter((name) => name.startsWith("Dance"))).toHaveLength(3);
  expect(names("a")).not.toContain("Quiet Club");
  expect(suggestClubs(all, "a", 99)).toHaveLength(all.length);
});
