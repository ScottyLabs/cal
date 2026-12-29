import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PhoneAccount } from "../app/components/frame/Account";
import Frame from "../app/components/frame/Frame";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import Providers from "../app/components/frame/Providers";

vi.mock("../app/utils/api/schedules", () => ({
  getSchedule: vi.fn(),
  listSchedules: () => Promise.resolve([]),
}));

const NOTHING = { schedule_id: 1, courses: [], clubs: [] };

beforeEach(() => {
  vi.mocked(getSchedule).mockResolvedValue(NOTHING);
  vi.stubGlobal("innerWidth", 390);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(api, "get").mockResolvedValue({ data: [] });
});
afterEach(() => void vi.stubGlobal("innerWidth", 1280));

async function show(page: ReactNode) {
  render(
    <Providers>
      <Frame>{page}</Frame>
    </Providers>,
  );
  await act(async () => {});
}

const trigger = () => screen.getByRole("button", { name: /^Account/ });
const menu = async () => {
  fireEvent.click(trigger());
  return (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
};

it.each([390, 1280])("has one menu with everything, %i wide", async (width) => {
  vi.stubGlobal("innerWidth", width);
  const hosts = [
    { id: 4, name: "Origami Club", type: "CLUB" },
    { id: 5, name: "15-122 Principles of Imperative Computation", type: "COURSE" },
  ];
  vi.mocked(api.get).mockImplementation((path) =>
    Promise.resolve({ data: path === "/me/organizations" ? hosts : [] }),
  );
  await show(<PhoneAccount />);
  expect(await menu()).toEqual([
    "Find a time",
    "Share your week",
    "Connect Google Calendar",
    "Add to another calendar",
    "OOrigami Club",
    "15-122",
    "Theme System",
    "Send feedback",
    "Sign out test",
    "Delete account",
  ]);
  expect(screen.getByRole("menuitem", { name: "Origami Club" })).toHaveAttribute(
    "href",
    "/clubs/4?open=manage-4",
  );
});

it("keeps the page and an open dialog when the window becomes a phone, or a phone is turned", async () => {
  vi.stubGlobal("innerWidth", 1280);
  await show(<input aria-label="Page" />);
  const page = screen.getByLabelText("Page");
  fireEvent.click(trigger());
  fireEvent.click(await screen.findByRole("menuitem", { name: /Google Calendar$/ }));
  await screen.findByRole("dialog", { name: /Google Calendar/ });

  vi.stubGlobal("innerWidth", 390);
  act(() => void window.dispatchEvent(new Event("resize")));
  expect(screen.getByRole("dialog", { name: /Google Calendar/ })).toBeInTheDocument();
  expect(page).toBeInTheDocument();
});

it("has the clubs that the person manages first, also one they do not follow", async () => {
  vi.stubGlobal("innerWidth", 1280);
  vi.mocked(getSchedule).mockResolvedValue({
    ...NOTHING,
    clubs: [
      { org_id: 3, name: "Chess Club", logo: null },
      { org_id: 4, name: "Origami Club", logo: null },
    ],
  });
  const hosts = [
    { id: 4, name: "Origami Club", type: "CLUB" },
    { id: 9, name: "Trivia Club", type: "CLUB" },
  ];
  vi.mocked(api.get).mockImplementation((path) =>
    Promise.resolve({ data: path === "/me/organizations" ? hosts : [] }),
  );
  await show("Page");
  const clubs = await screen.findAllByRole("link", { name: / Club/ });
  expect(clubs.map((link) => link.textContent)).toEqual([
    "OOrigami ClubYou manage this",
    "TTrivia ClubYou manage this",
    "CChess Club",
  ]);
});
