import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "../context/ToastContext";

afterEach(() => void vi.useRealTimers());

const wait = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));

it("keeps a message for as long as the keyboard is on its button", () => {
  vi.useFakeTimers();
  const Unfollow = () => {
    const toast = useToast();
    const action = { label: "Undo", onClick: () => undefined };
    return <button onClick={() => toast({ message: "Unfollowed KGB", action })}>Unfollow</button>;
  };
  render(<Unfollow />, { wrapper: ToastProvider });
  fireEvent.click(screen.getByText("Unfollow"));
  const undo = screen.getByRole("button", { name: "Undo" });
  act(() => undo.focus());
  wait(60);
  expect(undo).toBeInTheDocument();
  act(() => undo.blur());
  wait(7);
  expect(undo).not.toBeInTheDocument();
});
