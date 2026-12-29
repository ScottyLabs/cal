import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Providers from "../app/components/frame/Providers";
import PlanView from "../app/components/plan/PlanView";
import { changePlan, chooseTime, fetchPlan, type Plan, saveAnswer } from "../app/utils/api/plans";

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

it("is chosen for every week, from which day until when", async () => {
  const asked = { "2099-02-05": [540, 720] };
  const person = (id: number) => ({ id, name: `P${id}`, busy: {}, asked, has_classes: true });
  vi.mocked(fetchPlan).mockResolvedValue({
    ...plan,
    first_day: "2099-02-05",
    last_day: "2099-02-05",
    repeats: { frequency: "WEEKLY", interval: 1, count: null, until: "2099-05-01T03:59:59Z" },
    is_yours: true,
    you: { ...plan.you, marked: {} },
    people: [person(1), person(2)],
  } as unknown as Plan);
  vi.mocked(chooseTime).mockResolvedValue({ event_id: 7, key: "k" });
  render(
    <Providers>
      <PlanView token="weekly" />
    </Providers>,
  );
  expect(
    await screen.findByText("Find a time, 1 hour, every week until Apr 30, starting February 5"),
  ).toBeVisible();
  expect(await button("Thursdays, 9 - 10 AM")).toBeVisible();
  fireEvent.click(await button("Choose Thursdays, 9 AM"));
  expect(await screen.findByRole("dialog", { name: "Thursdays, 9 - 10 AM" })).toHaveTextContent(
    "Every Thursday until Apr 30, starting Feb 5.",
  );
});

it("keeps the responses when its name is put right", async () => {
  vi.mocked(fetchPlan).mockResolvedValue({
    ...plan,
    description: "",
    is_yours: true,
    you: { ...plan.you, marked: {} },
  } as unknown as Plan);
  vi.mocked(changePlan).mockResolvedValue({} as never);
  render(
    <Providers>
      <PlanView token="typo" />
    </Providers>,
  );
  fireEvent.click(await button("Edit event"));
  const name = await screen.findByLabelText("Event name");
  fireEvent.change(name, { target: { value: "15-440 project" } });
  fireEvent.click(await button("Save"));
  await waitFor(() =>
    expect(changePlan).toHaveBeenCalledWith(
      "typo",
      expect.objectContaining({ title: "15-440 project", minutes: 60 }),
    ),
  );
});
