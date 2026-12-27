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

it("shows all of any building", () => {
  const isWhole = (building: string) => {
    const { x, y, width, height } = boxOf(building);
    return [
      [320, 148],
      [460, 190],
    ].every((size) => {
      const { view } = viewAround(building, size as [number, number]);
      return (
        view.x < x &&
        view.y < y &&
        view.x + view.width > x + width &&
        view.y + view.height > y + height
      );
    });
  };
  expect(Object.keys(MAP).filter((building) => !isWhole(building))).toEqual([]);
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

it("has large codes on what is lit, and small ones on the rest", () => {
  const size = (name: string) => Number(code(name).getAttribute("font-size"));
  const { rerender } = render(<CampusMap withCodes codeSize={[11, 27]} />);
  expect(size("CUC")).toBe(11);
  const at = ["x", "y"].map((side) => Math.round(Number(code("CUC").getAttribute(side))));
  rerender(<CampusMap withCodes codeSize={[11, 27]} lit={{ CUC: "#c41230", POS: "#0077ba" }} />);
  expect(size("CUC")).toBeGreaterThan(20);
  expect(size("POS")).toBeLessThan(size("CUC"));
  expect(size("DH")).toBe(11);
  // It grows in its place.
  expect(Number(code("CUC").getAttribute("x"))).toBeCloseTo(at[0]!, 0);
});

it("leaves out a small code that one below its building would cover", () => {
  const { rerender } = render(<CampusMap withCodes codeSize={[18, 27]} />);
  expect(codes()).toContain("HOA");
  rerender(<CampusMap withCodes codeSize={[18, 27]} lit={{ POS: "#0077ba" }} />);
  expect(codes()).toContain("POS");
  expect(codes()).not.toContain("HOA");
});

it("fades the other lit buildings while one matters", () => {
  render(<CampusMap withCodes lit={{ DH: "#0077ba", CUC: "#c41230" }} chosen="DH" />);
  const shape = (name: string) => document.querySelector(`[data-building="${name}"]`);
  expect(shape("CUC")).toHaveClass("opacity-25");
  expect(code("CUC")).toHaveClass("fill-muted");
  expect(shape("DH")).not.toHaveClass("opacity-25");
  expect(shape("TEP")).not.toHaveClass("opacity-25");
});
