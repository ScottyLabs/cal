import { expect, it } from "vitest";
import { buildingOf } from "@components/skyline/buildings";
import { BUILDINGS } from "../app/utils/buildings";

const isPath = (path: string) => /^(M[^a-zA-Z]+[a-zA-Z][^M]*)*$/.test(path);

it("draws every building at any width", () => {
  for (const code of Object.keys(BUILDINGS)) {
    for (const width of [30, 60, 200, 700]) {
      const { walls, windows } = buildingOf(code, width);
      expect(walls + windows, `${code} ${width}`).not.toMatch(/NaN|undefined|Infinity/);
      expect([walls, windows].every(isPath)).toBe(true);
      expect(walls).not.toBe("");
    }
  }
});

it("has trees outdoors, and a plain building where the place is not known", () => {
  expect(buildingOf("The Cut", 80).windows).toBe("");
  expect(buildingOf("Room TBA", 80)).toEqual(buildingOf("Somewhere", 80));
});
