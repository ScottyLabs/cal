import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import CampusMap, { INK } from "../app/components/place/CampusMap";
import { boxOf, viewAround } from "../app/components/place/drawing";
import { MAP, MAP_BOX } from "../app/utils/campusMap";
import { PALETTE } from "../app/utils/orgColors";

const codes = () => [...document.querySelectorAll("text")].map(({ textContent }) => textContent);
const code = (name: string) =>
  [...document.querySelectorAll("text")].find(({ textContent }) => textContent === name)!;

it("is all of campus, or the part around a building", () => {
  const { container, rerender } = render(<CampusMap />);
  const svg = container.querySelector("svg")!;
  expect(svg).toHaveAttribute("viewBox", MAP_BOX);
  expect(svg).toHaveAttribute("aria-hidden", "true");
  expect(codes()).toEqual([]);

  rerender(<CampusMap around="DH" size={[320, 148]} withCodes />);
  const [, , width, height] = svg.getAttribute("viewBox")!.split(" ").map(Number);
  expect(width! / height!).toBeCloseTo(320 / 148);
  expect(codes()).toEqual(["DH", "WEH"]);
});

it.each(Object.keys(MAP))("shows all of %s", (building) => {
  const { x, y, width, height } = boxOf(building);
  for (const size of [
    [320, 148],
    [336, 132],
    [460, 190],
  ] as [number, number][]) {
    const { view } = viewAround(building, size);
    expect(view.x).toBeLessThan(x);
    expect(view.y).toBeLessThan(y);
    expect(view.x + view.width).toBeGreaterThan(x + width);
    expect(view.y + view.height).toBeGreaterThan(y + height);
  }
});

it("writes the code of a small building only when it is lit, and then below it", () => {
  const { rerender } = render(<CampusMap withCodes />);
  expect(codes()).toEqual(expect.arrayContaining(["CUC", "DH", "TEP"]));
  expect(codes()).not.toContain("SCO");
  rerender(<CampusMap withCodes lit={{ SCO: PALETTE[0] }} />);
  const { y, height } = boxOf("SCO");
  expect(Number(code("SCO").getAttribute("y"))).toBeGreaterThan(y + height);
  // It is not on the color.
  expect(code("SCO")).toHaveClass("fill-ink");
});

it("has dark letters on light colors", () => {
  render(<CampusMap withCodes lit={{ DH: "#0077ba", TEP: "#e0a100", CUC: "#fdb515", WEH: INK }} />);
  const fill = (name: string) => code(name).getAttribute("style");
  expect(fill("DH")).toMatch(/#ffffff|255, 255, 255/i);
  expect(fill("TEP")).toMatch(/#16171a|22, 23, 26/i);
  expect(fill("CUC")).toEqual(fill("TEP"));
  // The color of text turns light in dark mode, and what is on it dark.
  expect(code("WEH")).toHaveClass("fill-surface");
});
