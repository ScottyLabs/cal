import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import SubscribeDialog from "../app/components/SubscribeDialog";
import { forgetAll } from "../app/data/store";
import { shareFeed, stopFeed } from "../app/utils/api/schedules";
import { ToastProvider } from "../context/ToastContext";

vi.mock("../app/utils/api/schedules");

const onChange = vi.fn();
const open = (isShared: boolean) =>
  render(
    <ToastProvider>
      <SubscribeDialog
        scheduleId={3}
        isShared={isShared}
        onChange={onChange}
        onConnectGoogle={vi.fn()}
        onClose={vi.fn()}
      />
    </ToastProvider>,
  );

beforeEach(() => {
  forgetAll();
  vi.clearAllMocks();
  vi.mocked(shareFeed).mockResolvedValue("https://api.test/feeds/x.ics");
});

it("makes a link that others can read only when someone asks for it", async () => {
  open(false);
  expect(await screen.findByText(/Anyone who has it can see your schedule/)).toBeVisible();
  expect(shareFeed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Create link" }));
  expect(await screen.findByRole("link", { name: "Apple Calendar" })).toHaveAttribute(
    "href",
    "webcal://api.test/feeds/x.ics",
  );
  expect(onChange).toHaveBeenCalledOnce();
});

it("has the one that is there, until it is turned off", async () => {
  open(true);
  fireEvent.click(await screen.findByRole("button", { name: "Turn off link" }));
  await waitFor(() => expect(stopFeed).toHaveBeenCalledWith(3));
  expect(onChange).toHaveBeenCalledOnce();
});
