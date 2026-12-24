import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ClubDirectory from "../app/(calendar)/clubs/ClubDirectory";
import { findClubs, toSearchable } from "../app/(calendar)/clubs/search";
import { memory } from "../app/hooks/useRemembered";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { ClubListing } from "../app/utils/types";
import { Providers } from "./test-utils";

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
const agape = club("Agap\u00e9 Ministry", { tags: ["Religious/Spiritual"] });
const anime = club("Vermillion Anime Club", { about: "We watch films and play video games." });
const clubs = [games, polo, agape, anime];

const names = (term: string, kind = "", from = clubs) =>
  findClubs(from.map(toSearchable), term, kind).map(({ name }) => name);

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
    ["agape", "Agap\u00e9 Ministry"],
    ["boardgame", "Board Game Club"],
    ["club anime", "Vermillion Anime Club"],
    ["sport", "Men's Water Polo"],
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

describe("ClubDirectory", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-23T17:00:00Z"), toFake: ["Date"] });
    memory.clear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(getSchedule).mockResolvedValue({
      schedule_id: 1,
      courses: [],
      clubs: [
        { org_id: games.id, name: games.name },
        { org_id: 900, name: "University Events" },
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
        <ClubDirectory />
      </Providers>,
    );
  };
  const section = async (name: string) =>
    within((await screen.findByRole("heading", { name })).closest("section")!);
  const links = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"));

  it("has the followed hosts first with when they are next, then the other clubs", async () => {
    open();
    const following = await section("Following");
    expect(following.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "Board Game ClubNext: Sat, 1 PM",
      // A campus group is not in the list of clubs, so when it is next is not known.
      "University Events",
    ]);
    const all = await section("All clubs");
    expect(all.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Men's Water Polo",
      "Agap\u00e9 Ministry",
      "Vermillion Anime Club",
    ]);
  });

  it("keeps a club in its place when it is followed", async () => {
    vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    open();
    const all = await section("All clubs");
    vi.mocked(getSchedule).mockResolvedValue({
      schedule_id: 1,
      courses: [],
      clubs: [{ org_id: polo.id, name: polo.name }],
    });
    fireEvent.click(all.getByRole("button", { name: "Follow Men's Water Polo" }));
    expect(
      await all.findByRole("button", { name: "Following Men's Water Polo" }),
    ).toBeInTheDocument();
    expect(
      (await section("Following")).getByRole("link", { name: /Men's Water Polo/ }),
    ).toBeInTheDocument();
  });

  it("searches all clubs, followed or not, and remembers it", async () => {
    const { unmount } = open();
    await section("All clubs");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "games" } });
    await waitFor(() => expect(screen.queryByText("Men's Water Polo")).not.toBeInTheDocument());
    const found = [`/clubs/${games.id}`, `/clubs/${anime.id}`];
    expect(links().slice(-2)).toEqual(found);

    unmount();
    open();
    expect(await screen.findByRole("link", { name: "Board Game Club" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("games");
    expect(links().slice(-2)).toEqual(found);
  });

  it("narrows by kind, and says when nothing is left", async () => {
    open();
    await section("All clubs");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Faith" } });
    await waitFor(() => expect(links().at(-1)).toBe(`/clubs/${agape.id}`));
    expect(screen.queryByText("Vermillion Anime Club")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "polo" } });
    expect(await screen.findByText("No clubs found.")).toBeInTheDocument();
  });

  it("offers another try when the clubs do not load", async () => {
    open(Promise.reject(new Error("500")));
    const retry = await screen.findByRole("button", { name: "Try again" });
    vi.mocked(api.get).mockResolvedValue({ data: clubs });
    fireEvent.click(retry);
    expect(await section("All clubs")).toBeTruthy();
  });
});
