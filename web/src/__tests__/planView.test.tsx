import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Providers from "../app/components/frame/Providers";
import PlanView from "../app/components/plan/PlanView";
import { fetchPlan, type Plan, saveAnswer } from "../app/utils/api/plans";

vi.mock("../app/utils/api/calendar", () => ({ fetchSessions: () => Promise.resolve([]) }));
vi.mock("../app/utils/api/plans");

const plan = {
  minutes: 60,
  first_day: "2099-02-03",
  last_day: "2099-02-04",
  day_start: 540,
  day_end: 720,
  title: "Project",
  asks: "Amy",
  location: "",
  timezone: "America/New_York",
  version: "1",
  you: { taken: {}, marked: null, skips: {}, has_classes: false },
  people: [],
} as unknown as Plan;

const cell = () => screen.findByRole("button", { name: "Tue, Feb 3, 9 - 9:30 AM" });
const button = (name: string) => screen.findByRole("button", { name });

it("keeps the hours that someone marked until they are saved or given up", async () => {
  vi.mocked(fetchPlan).mockResolvedValue(plan);
  window.history.replaceState(null, "", "/clubs");
  window.history.pushState(null, "", "/events/find/abc");
  const show = () =>
    render(
      <Providers>
        <PlanView token="abc" />
      </Providers>,
    );
  show();
  fireEvent.keyDown(await cell(), { key: " " });

  act(() => window.history.back());
  fireEvent.click(await button("Keep editing"));
  await waitFor(() => expect(window.location.pathname).toBe("/events/find/abc"));
  // The page is loaded again, or they had to sign in.
  cleanup();
  show();
  expect(await cell()).toHaveAttribute("aria-pressed", "true");

  const marked = { "2099-02-03": [[540, 570]] };
  vi.mocked(saveAnswer).mockResolvedValue({} as never);
  const saved = { ...plan, you: { ...plan.you, marked } } as unknown as Plan;
  vi.mocked(fetchPlan).mockResolvedValue(saved);
  fireEvent.click(await button("Share availability"));
  await waitFor(() => expect(saveAnswer).toHaveBeenCalledWith("abc", { busy: marked, skips: {} }));
  await waitFor(() => expect(sessionStorage).toHaveLength(0));
});
