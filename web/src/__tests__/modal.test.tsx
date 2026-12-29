import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Modal from "../app/components/Modal";

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => vi.useRealTimers());

it("takes the second tap of a double tap, which would hit what was below", () => {
  const onTab = vi.fn();
  function Page() {
    const [isOpen, setIsOpen] = useState(true);
    return (
      <>
        <button onClick={onTab}>Events</button>
        <Modal show={isOpen} title="Sign up" onClose={() => setIsOpen(false)}>
          Hello
        </Modal>
      </>
    );
  }
  render(<Page />);
  const tab = screen.getByText("Events");
  const at = { clientX: 300, clientY: 800, detail: 1 };
  fireEvent.click(screen.getByRole("button", { name: "Close" }), at);
  fireEvent.click(tab, { ...at, clientX: 310 });
  expect(onTab).not.toHaveBeenCalled();
  fireEvent.click(tab, { ...at, clientX: 100 });
  expect(onTab).toHaveBeenCalledTimes(1);
  act(() => void vi.advanceTimersByTime(500));
  fireEvent.click(tab, at);
  expect(onTab).toHaveBeenCalledTimes(2);
});
