import { act, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import PlaceField from "../app/components/place/PlaceField";
import { fetchPlaces, type FoundPlace } from "../app/utils/api/places";

const room = (number: string): FoundPlace => ({
  code: `DH-${number}`,
  text: `DH ${number}`,
  detail: "Doherty Hall, floor 1",
  building: "DH",
});
const DOHERTY = { code: "DH", text: "Doherty Hall", detail: "DH", building: "DH" };
const RASHID = {
  code: "GHC-4401",
  text: "Rashid Auditorium, GHC 4401",
  detail: "Gates & Hillman Centers, floor 4",
  building: "GHC",
};
const CUT = { code: "CUT", text: "The Cut", detail: "Outdoors", building: null };

const onEscape = vi.fn<() => void>();

function Form({ first = "" }: { first?: string }) {
  const [location, setLocation] = useState(first);
  return (
    <form
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) onEscape();
      }}
    >
      <PlaceField value={location} onChange={setLocation} />
    </form>
  );
}

const field = () => screen.getByRole<HTMLInputElement>("combobox", { name: "Location" });
const wait = (ms = 130) => act(() => vi.advanceTimersByTimeAsync(ms));
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const press = (key: string) => fireEvent.keyDown(field(), { key });
/** Whether Enter is left to the form, which it then submits. */
function isLeftToTheForm() {
  const event = createEvent.keyDown(field(), { key: "Enter" });
  fireEvent(field(), event);
  return !event.defaultPrevented;
}
const options = () => screen.queryAllByRole("option").map(({ textContent }) => textContent);
const active = () =>
  screen
    .queryAllByRole("option")
    .find(({ id }) => id === field().getAttribute("aria-activedescendant"))?.textContent;
const drawing = () => document.querySelector("[data-building]")?.closest("svg");
const lit = () =>
  [...document.querySelectorAll<SVGPathElement>("[data-building]")]
    .filter(({ style }) => style.fill)
    .map(({ dataset }) => dataset.building);

async function find(value: string, ...places: FoundPlace[]) {
  vi.mocked(fetchPlaces).mockResolvedValue(places);
  type(value);
  await wait();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  window.innerWidth = 1440;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.useRealTimers());

it("lists what fits, with the building of the active row on the map and what was typed last", async () => {
  render(<Form />);
  expect(field()).toHaveAttribute("aria-expanded", "false");
  await find("doherty 12", room("1212"), room("1211"), RASHID, DOHERTY);
  expect(field()).toHaveAttribute("aria-expanded", "true");
  expect(field()).toHaveAttribute(
    "aria-controls",
    screen.getByRole("listbox", { name: "Matching locations" }).id,
  );
  expect(options()).toEqual([
    "DH 1212Doherty Hall, floor 1",
    "DH 1211Doherty Hall, floor 1",
    "GHC 4401Rashid Auditorium, Gates & Hillman Centers, floor 4",
    "DHDoherty Hall",
    'Use "doherty 12"',
  ]);
  expect(active()).toBe(options()[0]);
  expect(lit()).toEqual(["DH"]);
  press("ArrowDown");
  press("ArrowDown");
  expect(lit()).toEqual(["GHC"]);
});

it("writes the row that is chosen with the keyboard, and does not send the form with it", async () => {
  render(<Form />);
  await find("doherty 12", room("1212"), room("1211"));
  press("ArrowUp");
  expect(active()).toBe('Use "doherty 12"');
  press("ArrowDown");
  press("ArrowDown");
  expect(isLeftToTheForm()).toBe(false);
  expect(field()).toHaveValue("DH 1211");
  expect(options()).toEqual([]);
  expect(screen.getByText("Doherty Hall, floor 1")).toBeInTheDocument();
  // Chosen, it is not looked for again.
  await wait(1000);
  expect(options()).toEqual([]);
  expect(fetchPlaces).toHaveBeenCalledTimes(1);
  expect(isLeftToTheForm()).toBe(true);
});

it("writes the row that is clicked, and keeps the focus in the field", async () => {
  render(<Form />);
  await find("rashid", RASHID);
  expect(fireEvent.mouseDown(screen.getByRole("option", { name: /^GHC 4401/ }))).toBe(false);
  fireEvent.click(screen.getByRole("option", { name: /^GHC 4401/ }));
  expect(field()).toHaveValue("Rashid Auditorium, GHC 4401");
});

it("keeps any other text as it was typed", async () => {
  render(<Form />);
  await find("doherty 12", room("1212"));
  fireEvent.click(screen.getByRole("option", { name: 'Use "doherty 12"' }));
  expect(field()).toHaveValue("doherty 12");
  expect(options()).toEqual([]);

  await find("Morewood kitchen");
  expect(options()).toEqual(['Use "Morewood kitchen"']);
  fireEvent.blur(field());
  expect(field()).toHaveValue("Morewood kitchen");
  expect(options()).toEqual([]);
});

it("asks once for a word that is typed fast, and ignores an answer that comes late", async () => {
  const answers = new Map<string, (places: FoundPlace[]) => void>();
  vi.mocked(fetchPlaces).mockImplementation(
    (q) => new Promise((resolve) => answers.set(q, resolve)),
  );
  render(<Form />);
  type("d");
  await wait(50);
  type("doh");
  await wait();
  type("rashid");
  await wait();
  expect([...answers.keys()]).toEqual(["doh", "rashid"]);
  expect(vi.mocked(fetchPlaces).mock.calls[0]![1].aborted).toBe(true);

  await act(async () => answers.get("rashid")!([RASHID]));
  await act(async () => answers.get("doh")!([DOHERTY]));
  expect(options()).toHaveLength(2);
  expect(options()[0]).toMatch(/^GHC 4401/);
});

it("does not take the first row for fewer letters than were typed", async () => {
  render(<Form />);
  await find("doh", DOHERTY);
  type("doherty kitchen");
  expect(options()).toEqual(["DHDoherty Hall", 'Use "doherty kitchen"']);
  expect(isLeftToTheForm()).toBe(false);
  expect(field()).toHaveValue("doherty kitchen");
  await wait();
  expect(options()).toEqual([]);
});

it("takes any text while the API is slow, and when it fails", async () => {
  vi.mocked(fetchPlaces).mockReturnValue(new Promise(() => undefined));
  render(<Form />);
  type("DH 1212");
  await wait(5000);
  expect(options()).toEqual([]);
  expect(isLeftToTheForm()).toBe(false);
  expect(field()).toHaveValue("DH 1212");
  expect(isLeftToTheForm()).toBe(true);

  vi.mocked(fetchPlaces).mockRejectedValue(new Error("no"));
  type("DH 1213");
  await wait();
  expect(options()).toEqual(['Use "DH 1213"']);
  press("Enter");
  expect(field()).toHaveValue("DH 1213");
});

it("closes with Escape before the panel around it does, and opens again with an arrow", async () => {
  render(<Form />);
  await find("dh", DOHERTY);
  press("Escape");
  expect(options()).toEqual([]);
  expect(field()).toHaveValue("dh");
  expect(onEscape).not.toHaveBeenCalled();
  press("ArrowDown");
  await wait();
  expect(options()).toHaveLength(2);
  press("Escape");
  press("Escape");
  expect(onEscape).toHaveBeenCalledTimes(1);
});

it("lights nothing for a place that is not on the map, and has no map without any that is", async () => {
  render(<Form />);
  await find("the cut", CUT, DOHERTY);
  expect(options()[0]).toBe("The CutOutdoors");
  expect(drawing()).toBeInTheDocument();
  expect(lit()).toEqual([]);
  await find("the cu", CUT);
  expect(drawing()).toBeUndefined();
});

it("offers Online and a room to book while it is empty", () => {
  render(<Form />);
  expect(screen.getByRole("link", { name: "Book a room on 25Live" })).toBeInTheDocument();
  const online = screen.getByRole("button", { name: "Online" });
  // As the keyboard does.
  fireEvent.click(online, { detail: 0 });
  expect(field()).toHaveValue("Online");
  expect(field()).toHaveFocus();
  expect(online).not.toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

it("asks nothing until someone types", async () => {
  render(<Form first="DH 1212" />);
  fireEvent.focus(field());
  await wait(1000);
  expect(fetchPlaces).not.toHaveBeenCalled();
  type("");
  await wait(1000);
  expect(fetchPlaces).not.toHaveBeenCalled();
});
